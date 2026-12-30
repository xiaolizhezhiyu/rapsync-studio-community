// Windows hardware I/O for RapSync. No WebRTC capture or Chromium output device.
// One audio worklet and two WASAPI threads exchange 48 kHz interleaved stereo.
// The UI never handles the stream. Device names, state and errors are separate.
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <endpointvolume.h>
#include <functiondiscoverykeys_devpkey.h>
#include <avrt.h>
#include <wrl/client.h>
#include <string>
#include <vector>
#include <algorithm>
#include <thread>
#include <cmath>
#include <cstdint>
#include <memory>
using Microsoft::WRL::ComPtr;
using std::wstring;
#define API extern "C" __declspec(dllexport)
#define CHECK(call) do { HRESULT result_ = (call); if(FAILED(result_))return result_; } while(0)

namespace {
constexpr unsigned capacity = 32768, mask = capacity-1;
constexpr unsigned rate = 48000;
// Indexes are shared with desktop-audio.js. Only the producer publishes a
// write cursor, only the consumer publishes a read cursor. Wrap is intentional.
enum Index { OUT_WRITE, OUT_READ, OUT_SESSION, OUT_ERROR, OUT_SIGNAL, OUT_PEAK, XRUNS, PADDING,
             IN_WRITE, IN_READ, IN_SESSION, IN_ERROR, IN_CHANNELS, IN_FRAMES, OUT_FRAMES, MIX_RATE,
             MIX_CHANNELS, IN_RATE, IN_DROPS, OUT_LAG, MONITOR, MONITOR_MODE, IN_PEAK, CLOCK_TICKS,
             TUNED_MONITOR, IN_DISCONTINUITIES, MONITOR_QUEUE, TUNED_QUEUE,
             MONITOR_RESYNCS, TUNED_RESYNCS, INPUT_PACKET };
static_assert(TUNED_MONITOR==24 && IN_DISCONTINUITIES==25 && INPUT_PACKET==30,"desktop-audio.js control slots");
struct Shared {
    volatile LONG control[64];
    float playback[capacity*2], input[capacity*2];
    LONG get(Index n) const {return InterlockedCompareExchange(const_cast<volatile LONG*>(&control[n]),0,0);}
    void put(Index n,LONG v){InterlockedExchange(&control[n],v);}
    void inc(Index n,LONG v=1){InterlockedExchangeAdd(&control[n],v);}
};
static_assert(sizeof(Shared)==524544,"shared audio layout");
struct Apartment {
    HRESULT hr=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
    ~Apartment(){if(SUCCEEDED(hr))CoUninitialize();}
};
struct Event {
    HANDLE value;
    explicit Event(bool manual=false):value(CreateEventW(nullptr,manual,FALSE,nullptr)){}
    ~Event(){if(value)CloseHandle(value);}
};
struct Priority {
    DWORD task=0;
    HANDLE resource=AvSetMmThreadCharacteristicsW(L"Audio",&task);
    ~Priority(){if(resource)AvRevertMmThreadCharacteristics(resource);}
};
HRESULT enumerator(ComPtr<IMMDeviceEnumerator>& out){
    return CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_ALL,IID_PPV_ARGS(&out));
}
wstring deviceId(IMMDevice* d){
    LPWSTR raw=nullptr;
    if(!d||FAILED(d->GetId(&raw))||!raw)return {};
    wstring s(raw);CoTaskMemFree(raw);return s;
}
wstring readString(IPropertyStore* props,REFPROPERTYKEY key){
    PROPVARIANT value;PropVariantInit(&value);
    wstring s;
    if(SUCCEEDED(props->GetValue(key,&value))){
        if(value.vt==VT_LPWSTR&&value.pwszVal)s=value.pwszVal;
        if(value.vt==VT_CLSID&&value.puuid&&!IsEqualGUID(*value.puuid,GUID_NULL)){
            wchar_t buf[48]={};StringFromGUID2(*value.puuid,buf,48);s=buf;
        }
    }
    PropVariantClear(&value);return s;
}
struct Notifications final:IMMNotificationClient{
    volatile LONG refs=1,revision=0;
    ULONG STDMETHODCALLTYPE AddRef() override {return InterlockedIncrement(&refs);}
    ULONG STDMETHODCALLTYPE Release() override {return InterlockedDecrement(&refs);}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid,void** object) override {
        if(!object)return E_POINTER;
        *object=nullptr;
        if(iid!=__uuidof(IUnknown)&&iid!=__uuidof(IMMNotificationClient))return E_NOINTERFACE;
        *object=static_cast<IMMNotificationClient*>(this);AddRef();return S_OK;
    }
    HRESULT changed(){InterlockedIncrement(&revision);return S_OK;}
    HRESULT STDMETHODCALLTYPE OnDefaultDeviceChanged(EDataFlow,ERole,LPCWSTR) override {return changed();}
    HRESULT STDMETHODCALLTYPE OnDeviceAdded(LPCWSTR) override {return changed();}
    HRESULT STDMETHODCALLTYPE OnDeviceRemoved(LPCWSTR) override {return changed();}
    HRESULT STDMETHODCALLTYPE OnDeviceStateChanged(LPCWSTR,DWORD) override {return changed();}
    HRESULT STDMETHODCALLTYPE OnPropertyValueChanged(LPCWSTR,const PROPERTYKEY key) override {
        if(IsEqualPropertyKey(key,PKEY_Device_FriendlyName))return changed();
        return S_OK;
    }
};
Notifications notifications;
ComPtr<IMMDeviceEnumerator> watcher;

struct Stream {
    Shared* memory;
    bool capture,verify;
    int session;
    wstring id;
    Event stop{true}, ready{true}, signal;
    std::thread worker;
    HRESULT started=E_PENDING;
    unsigned monitorRead=0;
    LONG monitorSession=0;
    bool primed=false,monitorPrimed=false;
    unsigned renderGuard=0;
    Stream(Shared* b,bool c,bool test,int token,LPCWSTR endpoint)
        :memory(b),capture(c),verify(test),session(token),id(endpoint?endpoint:L""){}
    ~Stream(){
        SetEvent(stop.value);
        if(worker.joinable())worker.join();
    }
    void announce(){
        Shared& m=*memory;
        if(capture){
            m.put(IN_ERROR,0);m.put(IN_FRAMES,0);m.put(IN_DROPS,0);m.put(IN_DISCONTINUITIES,0);
            m.put(INPUT_PACKET,0);m.put(IN_SESSION,session);
        }else{
            m.put(OUT_ERROR,0);m.put(OUT_READ,m.get(OUT_WRITE));m.put(OUT_SIGNAL,0);
            m.put(MONITOR_QUEUE,0);m.put(MONITOR_RESYNCS,0);
            m.put(OUT_PEAK,0);m.put(OUT_FRAMES,0);m.put(XRUNS,0);m.put(OUT_SESSION,session);
        }
        started=S_OK; SetEvent(ready.value);
    }
    void store(const float* src,unsigned frames,unsigned channels){
        Shared& m=*memory;
        unsigned w=m.get(IN_WRITE),r=m.get(IN_READ),used=w-r;
        if(used>capacity || frames>capacity-used){m.inc(IN_DROPS,frames);return;}
        float peak=0;
        for(unsigned i=0;i<frames;++i){
            float a=src?src[i*channels]:0,b=src&&channels>1?src[i*channels+1]:a;
            if(!std::isfinite(a))a=0;
            if(!std::isfinite(b))b=0;
            const unsigned j=((w+i)&mask)*2;
            m.input[j]=a;m.input[j+1]=b;
            peak=std::max(peak,std::max(std::abs(a),std::abs(b)));
        }
        m.put(INPUT_PACKET,frames);m.put(IN_WRITE,w+frames);m.inc(IN_FRAMES,frames);m.put(IN_PEAK,LONG(std::min(peak,1.f)*10000));
    }
    void fill(float* dst,unsigned n,unsigned channels,unsigned padding){
        Shared& m=*memory;
        unsigned r=m.get(OUT_READ),w=m.get(OUT_WRITE),available=w-r;
        if(available>capacity){r=w;available=0;primed=false;}
        // If a Bluetooth profile change stalls the render callback, discard
        // stale playback, never minutes of new audio at the old cursor.
        if(available>5760){r=w-1440;available=1440;m.inc(XRUNS);}
        // The first live graph can stall the worklet for several periods.
        // Only price in that burst when starting with capture already open.
        // Raw monitoring below has its own queue. OUT_LAG reports the real
        // backing depth to the recording clock, including any recovery guard.
        const LONG inputSession=m.get(IN_SESSION);
        const unsigned period=std::min(n,480u);
        const unsigned reserve=(inputSession?3u:1u)*period;
        const unsigned prime=std::max(768u,n+reserve+128u+renderGuard);
        if(!primed&&available>=prime)primed=true;
        const unsigned take=primed?std::min(available,n):0;
        if(primed&&take<n){
            primed=false;renderGuard=std::min(960u,renderGuard+period);m.inc(XRUNS);
        }
        unsigned iw=m.get(IN_WRITE);
        if(inputSession!=monitorSession){
            monitorRead=iw;monitorSession=inputSession;monitorPrimed=false;m.put(MONITOR_RESYNCS,0);
        }
        const float gain=std::clamp(m.get(MONITOR),0L,1000L)*.001f;
        unsigned buffered=iw-monitorRead;
        const unsigned packet=std::max(n,unsigned(std::max(0L,m.get(INPUT_PACKET))));
        // Use the real device packet size. Keep a small guard on low-period
        // endpoints, but never let the monitoring cursor change IN_READ.
        if(buffered>std::max(1920u,2*packet+n)){
            buffered=std::max(packet,std::min(960u,2*packet));
            monitorRead=iw-buffered;
            if(gain>0&&inputSession)m.inc(MONITOR_RESYNCS);
        }
        const unsigned readyFrames=std::max(packet,std::min(720u,packet+128));
        if(!monitorPrimed&&buffered>=readyFrames)monitorPrimed=true;
        const unsigned nt=inputSession&&monitorPrimed?std::min(n,buffered):0;
        if(nt<n)monitorPrimed=false;
        m.put(MONITOR_QUEUE,inputSession&&gain>0?buffered:0);
        const int mode=m.get(MONITOR_MODE);
        float peak=0;
        for(unsigned i=0;i<n;++i){
            const unsigned j=((r+i)&mask)*2;
            float a=i<take?m.playback[j]:0,b=i<take?m.playback[j+1]:0;
            peak=std::max(peak,std::max(std::abs(a),std::abs(b)));
            if(i<nt&&gain>0){
                const unsigned k=((monitorRead+i)&mask)*2;
                float l=m.input[k],h=m.input[k+1];
                if(mode==0)l=h=(l+h)*.5f;
                else if(mode==1)h=l;
                else if(mode==2)l=h;
                a+=gain*l;b+=gain*h;
            }
            a=std::isfinite(a)?std::clamp(a,-1.f,1.f):0;
            b=std::isfinite(b)?std::clamp(b,-1.f,1.f):0;
            dst[i*channels]=channels==1?(a+b)*.5f:a;
            if(channels>1)dst[i*channels+1]=b;
            for(unsigned ch=2;ch<channels;++ch)dst[i*channels+ch]=0;
        }
        monitorRead+=nt;
        m.put(OUT_READ,r+take);m.inc(OUT_FRAMES,take);
        m.put(OUT_PEAK,LONG(std::min(peak,1.f)*10000));
        if(peak>.0001f)m.inc(OUT_SIGNAL,take);
        m.put(PADDING,padding);m.put(OUT_LAG,padding+available);
    }
    HRESULT testInput(){
        // The diagnostic uses a synthetic input and a silent render flag.
        // It never opens a physical microphone.
        memory->put(IN_CHANNELS,2);memory->put(IN_RATE,rate);
        announce();
        float samples[960];unsigned j=0;
        ULONGLONG start=GetTickCount64();
        while(WaitForSingleObject(stop.value,3)==WAIT_TIMEOUT){
            while((GetTickCount64()-start)*48>=j+480){
                for(unsigned i=0;i<480;++i,++j){
                    samples[2*i]=.2f*float(std::sin(j*6.283185307179586*220/rate));
                    samples[2*i+1]=.1f*float(std::sin(j*6.283185307179586*660/rate));
                }
                store(samples,480,2);
            }
        }
        return S_OK;
    }
    HRESULT run(){
        Apartment apt;
        if(capture&&verify)return testInput();
        ComPtr<IMMDeviceEnumerator> devices;CHECK(enumerator(devices));
        ComPtr<IMMDevice> endpoint;
        if(id.empty()){CHECK(devices->GetDefaultAudioEndpoint(capture?eCapture:eRender,eMultimedia,&endpoint));}
        else {CHECK(devices->GetDevice(id.c_str(),&endpoint));}
        ComPtr<IMMEndpoint> direction;CHECK(endpoint.As(&direction));
        EDataFlow flow;CHECK(direction->GetDataFlow(&flow));
        if(flow!=(capture?eCapture:eRender))return AUDCLNT_E_WRONG_ENDPOINT_TYPE;
        DWORD state=0;CHECK(endpoint->GetState(&state));
        if(state!=DEVICE_STATE_ACTIVE)return AUDCLNT_E_DEVICE_INVALIDATED;
        ComPtr<IAudioClient> client;
        CHECK(endpoint->Activate(__uuidof(IAudioClient),CLSCTX_ALL,nullptr,(void**)client.GetAddressOf()));
        WAVEFORMATEX* mix=nullptr;CHECK(client->GetMixFormat(&mix));
        unsigned channels=mix->nChannels;
        if(capture){memory->put(IN_RATE,mix->nSamplesPerSec);memory->put(IN_CHANNELS,std::min(2u,channels));}
        else {memory->put(MIX_RATE,mix->nSamplesPerSec);memory->put(MIX_CHANNELS,channels);}
        CoTaskMemFree(mix);
        if(channels<1||channels>64)return AUDCLNT_E_UNSUPPORTED_FORMAT;
        // Let the Windows shared engine convert 48 kHz to the actual endpoint
        // rate, including mono hands-free endpoints and 44.1 kHz stereo.
        WAVEFORMATEX f={};f.wFormatTag=WAVE_FORMAT_IEEE_FLOAT;
        f.nChannels=static_cast<WORD>(std::min(2u,channels));
        f.nSamplesPerSec=rate;f.wBitsPerSample=32;f.nBlockAlign=f.nChannels*4;
        f.nAvgBytesPerSec=rate*f.nBlockAlign;
        const DWORD flags=AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM|AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY|
                          AUDCLNT_STREAMFLAGS_EVENTCALLBACK|AUDCLNT_STREAMFLAGS_NOPERSIST;
        CHECK(client->Initialize(AUDCLNT_SHAREMODE_SHARED,flags,300000,0,&f,nullptr));
        CHECK(client->SetEventHandle(signal.value));
        UINT32 size=0;CHECK(client->GetBufferSize(&size));
        ComPtr<IAudioCaptureClient> in;
        ComPtr<IAudioRenderClient> out;
        if(capture){CHECK(client->GetService(IID_PPV_ARGS(&in)));}
        else{
            CHECK(client->GetService(IID_PPV_ARGS(&out)));
            BYTE* raw=nullptr;CHECK(out->GetBuffer(size,&raw));CHECK(out->ReleaseBuffer(size,AUDCLNT_BUFFERFLAGS_SILENT));
        }
        Priority priority;
        CHECK(client->Start());
        announce();
        bool receivedPacket=false;
        HANDLE events[]={stop.value,signal.value};
        for(;;){
            DWORD wait=WaitForMultipleObjects(2,events,FALSE,2200);
            if(wait==WAIT_OBJECT_0)break;
            if(wait!=WAIT_OBJECT_0+1)return wait==WAIT_TIMEOUT?HRESULT_FROM_WIN32(ERROR_TIMEOUT):E_FAIL;
            if(capture){
                for(;;){
                    UINT32 frames=0;CHECK(in->GetNextPacketSize(&frames));
                    if(!frames)break;
                    BYTE* raw=nullptr;DWORD dataFlags=0;
                    CHECK(in->GetBuffer(&raw,&frames,&dataFlags,nullptr,nullptr));
                    if(!frames)break;
                    // WASAPI may flag the first packet after Start. Only count
                    // discontinuities within a running input stream. This is
                    // an event count, not a claim about how many frames were lost.
                    if(receivedPacket&&(dataFlags&AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY))
                        memory->inc(IN_DISCONTINUITIES);
                    receivedPacket=true;
                    store(dataFlags&AUDCLNT_BUFFERFLAGS_SILENT?nullptr:reinterpret_cast<float*>(raw),frames,f.nChannels);
                    CHECK(in->ReleaseBuffer(frames));
                }
            }else{
                UINT32 padding=0;CHECK(client->GetCurrentPadding(&padding));
                if(padding>=size)continue;
                const UINT32 frames=size-padding;BYTE* raw=nullptr;
                CHECK(out->GetBuffer(frames,&raw));
                fill(reinterpret_cast<float*>(raw),frames,f.nChannels,padding);
                CHECK(out->ReleaseBuffer(frames,verify?AUDCLNT_BUFFERFLAGS_SILENT:0));
            }
        }
        client->Stop();return S_OK;
    }
    HRESULT open(){
        if(!stop.value||!ready.value||!signal.value)return E_OUTOFMEMORY;
        worker=std::thread([this]{
            HRESULT hr=E_FAIL;
            try{hr=run();}catch(...){hr=E_FAIL;}
            if(FAILED(hr))memory->put(capture?IN_ERROR:OUT_ERROR,hr);
            memory->put(capture?IN_SESSION:OUT_SESSION,0);
            if(started==E_PENDING){started=hr;SetEvent(ready.value);}
        });
        if(WaitForSingleObject(ready.value,8500)!=WAIT_OBJECT_0)return HRESULT_FROM_WIN32(ERROR_TIMEOUT);
        return started;
    }
};
// The host serializes all changes. Never join an audio worker under loader lock.
Stream* streams[2]={};
}
using Visitor=void(__stdcall*)(int,LPCWSTR,LPCWSTR,LPCWSTR,int,int);
API HRESULT rs_devices(Visitor visitor){
    if(!visitor)return E_POINTER;
    Apartment apt;ComPtr<IMMDeviceEnumerator> devices;CHECK(enumerator(devices));
    for(EDataFlow flow:{eRender,eCapture}){
        ComPtr<IMMDeviceCollection> collection;CHECK(devices->EnumAudioEndpoints(flow,DEVICE_STATEMASK_ALL,&collection));
        ComPtr<IMMDevice> def;devices->GetDefaultAudioEndpoint(flow,eMultimedia,&def);
        const wstring defaultId=deviceId(def.Get());
        UINT count=0;CHECK(collection->GetCount(&count));
        for(UINT i=0;i<count;++i){
            ComPtr<IMMDevice> d;ComPtr<IPropertyStore> props;DWORD state=0;
            if(FAILED(collection->Item(i,&d))||FAILED(d->GetState(&state))||FAILED(d->OpenPropertyStore(STGM_READ,&props)))continue;
            auto id=deviceId(d.Get()),name=readString(props.Get(),PKEY_Device_FriendlyName);
            const PROPERTYKEY container={{0x8c7ed206,0x3f8a,0x4827,{0xb3,0xab,0xae,0x9e,0x1f,0xae,0xfc,0x6c}},2};
            auto group=readString(props.Get(),container);
            if(!id.empty())visitor(flow==eCapture,id.c_str(),name.c_str(),group.c_str(),state,id==defaultId);
        }
    }
    return S_OK;
}
// Read the selected endpoint's volume without changing Windows defaults,
// volume, mute state, or the session of any other application.
API HRESULT rs_volume(LPCWSTR id,int* level,int* muted){
    if(!id||!*id||!level||!muted)return E_INVALIDARG;
    Apartment apt;ComPtr<IMMDeviceEnumerator> devices;CHECK(enumerator(devices));
    ComPtr<IMMDevice> endpoint;CHECK(devices->GetDevice(id,&endpoint));
    ComPtr<IAudioEndpointVolume> volume;
    CHECK(endpoint->Activate(__uuidof(IAudioEndpointVolume),CLSCTX_ALL,nullptr,(void**)volume.GetAddressOf()));
    float value=0;BOOL mute=FALSE;
    CHECK(volume->GetMasterVolumeLevelScalar(&value));CHECK(volume->GetMute(&mute));
    *level=static_cast<int>(std::round(std::clamp(value,0.f,1.f)*100));*muted=mute?1:0;
    return S_OK;
}
API HRESULT rs_watch(){
    if(watcher)return S_OK;
    CHECK(enumerator(watcher));
    return watcher->RegisterEndpointNotificationCallback(&notifications);
}
API void rs_unwatch(){
    if(watcher){watcher->UnregisterEndpointNotificationCallback(&notifications);watcher.Reset();}
}
API LONG rs_revision(){return InterlockedCompareExchange(&notifications.revision,0,0);}
API void rs_close(int input){
    int i=input?1:0;auto s=streams[i];streams[i]=nullptr;delete s;
}
API HRESULT rs_open(int input,LPCWSTR id,int session,void* buffer,int size,int verify){
    if(!buffer||size!=sizeof(Shared)||session<=0)return E_INVALIDARG;
    rs_close(input);
    try{
        std::unique_ptr<Stream> s(new Stream(static_cast<Shared*>(buffer),input!=0,verify!=0,session,id));
        const HRESULT hr=s->open();
        if(SUCCEEDED(hr))streams[input?1:0]=s.release();
        return hr;
    }catch(...){return E_FAIL;}
}
