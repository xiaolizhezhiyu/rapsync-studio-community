"""Offline tempo, phase and chroma estimators used by batch and interactive import."""
import numpy as np
from scipy import fft,signal
NOTES="C C# D D# E F F# G G# A A# B".split()
FPS=11025/55
def rowsum(x):return x/np.maximum(x.sum(-1,keepdims=True),1e-10)
def onsets(x):
    window=np.hanning(512).astype('f')
    frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,(256,256)),512)[::55]
    power=[]
    for start in range(0,len(frames),4096):
        p=abs(fft.rfft(frames[start:start+4096]*window,axis=1,workers=2))
        power.append(np.log1p(np.add.reduceat(p,[1,5,10,20,35,65,100,155,210],axis=1)*6))
    p=np.concatenate(power)
    diff=np.maximum(0,p[2:]-p[:-2])
    out=np.pad((diff/np.maximum(diff.std(axis=0),.04)).sum(axis=1),(1,1))
    out=np.maximum(0,out-signal.fftconvolve(out,np.ones(39)/39,mode='same')*.85)
    return out/np.maximum(np.percentile(out,98),1e-4)
def pulses(x):
    size=fft.next_fast_len(max(524288,len(x)*6))
    x=x*np.hanning(len(x))**.35
    f=abs(fft.rfft(x,size))/max(x.sum(),1e-6);b=fft.rfftfreq(size,1/FPS)*60
    def strength(v):
        return np.interp(v,b,f)
    cand=np.arange(63.,193.,.02)
    # Choose a main pulse among multiple subdivisions, retaining ambiguous candidates.
    vals=strength(cand)+.52*strength(2*cand)+.23*strength(4*cand)+.18*strength(3*cand)+.1*strength(.5*cand)
    peaks=signal.find_peaks(vals,distance=90)[0]
    best=peaks[vals[peaks].argsort()[::-1]][:8]
    return [[round(float(cand[j]),2),round(float(vals[j]),3)] for j in best]
def beat_phase(x,bpm):
    period=60/bpm
    pos=np.arange(len(x))/(FPS*period)
    hist=np.bincount((np.round(pos*96)%96).astype(int),weights=x,minlength=96)
    smooth=np.convolve(np.tile(hist,3),signal.windows.gaussian(21,3),mode='same')[96:192]
    peak=int(smooth.argmax())
    phase=(peak/96*period+.003)%period
    if phase>period-.012:phase=0.
    return round(phase,4)
def chroma(x,sr,bass=False):
    hop=512 if bass else 1024
    n=4096;nf=8192
    win=np.hanning(n).astype('f')
    frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,(n//2,n//2)),n)[::hop]
    lo=29 if bass else 62
    hi=215 if bass else 1750
    out=[];dets=[];weights=[]
    for s in range(0,len(frames),160):
        a=abs(fft.rfft(frames[s:s+160]*win,nf,axis=1,workers=2))[:,:int(hi*nf/sr)+2]
        i,j=np.where((a[:,1:-1]>a[:,2:])&(a[:,1:-1]>a[:,:-2])&(a[:,1:-1]>a.max(1,keepdims=True)*(.23 if bass else .085)))
        j=j+1
        left=a[i,j-1];right=a[i,j+1];c=a[i,j]
        freqs=(j+(right-left)/(2*np.maximum(2*c-left-right,1.e-8)))*sr/nf
        midi=69+12*np.log2(freqs/440)
        wt=(c**(1.15 if bass else .72))*(freqs>=lo)*(freqs<hi)
        idx=np.round(midi).astype(int)
        dets.append(midi-idx);weights.append(wt)
        out.append((i,midi,wt,len(a)))
    det=np.angle(np.sum(np.exp(2j*np.pi*np.concatenate(dets))*np.concatenate(weights)))/(2*np.pi)
    vectors=[]
    for i,midi,wt,N in out:
        nn=midi-det
        pitch=np.round(nn).astype(int)
        v=np.bincount(i*12+pitch%12,weights=wt*np.exp(-3.4*(nn-pitch)**2),minlength=12*N).reshape(-1,12)
        vectors.append(v)
    v=np.concatenate(vectors)
    mask=np.minimum(1,v.sum(1)/max(np.percentile(v.sum(1),70)*.13,1e-8))
    return rowsum(v)*mask[:,None],round(float(det*100),1)
def keys(h,b):
    major=np.array([6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88])
    minor=np.array([6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17])
    pitch=rowsum(h.sum(0));bass=rowsum(b.sum(0))
    result=[]
    for mode,p in enumerate([major,minor]):
        scale=[0,2,4,5,7,9,11] if mode==0 else [0,2,3,5,7,8,10]
        for root in range(12):
            match=np.corrcoef(pitch,np.roll(p,root))[0,1]
            pct=pitch[[(root+s)%12 for s in scale]].sum()
            bp=bass[[(root+s)%12 for s in scale]].sum()
            score=.42*match+.32*pct+.16*bp+.10*bass[root]
            result.append((NOTES[root]+('m' if mode else ''),round(float(score),3),round(float(pct),3),round(float(bp),3)))
    return sorted(result,key=lambda r:-r[1])
