using Map=System.Collections.Generic.Dictionary<string,object>;

// Keep these field definitions next to the vocal editor contract. Timings on
// the wire always use the project clock; source frames never leave the editor.
static partial class McpStdio {
    static object[] VocalTools71(){
        var seconds=new {type="number",minimum=0,maximum=3600,description="工程时间，单位秒"};
        var note=new {type="number",minimum=24,maximum=96,description="MIDI 音高，支持小数"};
        var control=new {type="object",additionalProperties=false,required=new[]{"at","midi"},
            properties=new {at=seconds,midi=note}};
        var gesture=new {type="object",additionalProperties=false,required=new[]{"kind","start","end"},
            properties=new Map{
                {"kind",new {type="string",@enum=new[]{"pitch","curve","gain","dry","clear"},
                    description="pitch 指定一个目标，curve 画线，gain 为本轨气口增益，dry 局部不修音，clear 清除区间手动修音"}},
                {"start",seconds},{"end",seconds},{"clipId",NumberId},{"midi",note},
                {"deltaCents",new {type="number",minimum=-1200,maximum=1200}},
                {"snap",new {type="string",@enum=new[]{"key","semitone"}}},
                {"points",new {type="array",minItems=2,maxItems=24,items=control}},
                {"amount",Percent},{"keep",Percent},{"glideMs",new {type="number",minimum=0,maximum=180}},
                {"ease",new {type="string",@enum=new[]{"smooth","linear","early","late"}}},
                {"gainDb",new {type="number",minimum=-24,maximum=6}},
                {"fadeMs",new {type="integer",minimum=2,maximum=180}}
            }};
        var tone=new {type="object",additionalProperties=false,minProperties=1,properties=new Map{
            {"enabled",Flag},{"localOnly",Flag},{"strength",Percent},{"speed",new {type="number",minimum=1,maximum=100}},
            {"transition",new {type="number",minimum=0,maximum=180}},{"stability",new {type="number",minimum=0,maximum=90}},
            {"flex",new {type="number",minimum=0,maximum=50}},{"humanize",Percent},{"vibrato",Percent},{"formant",Percent},
            {"followSong",Flag},{"key",new {type="string",pattern="^[A-G][#b♯♭]?$"}},
            {"scale",new {type="string",@enum=new[]{"major","minor"}}},
            {"palette",new {type="string",@enum=new[]{"song","chromatic","pentatonic","harmonicMinor","dorian","blues","custom"}}},
            {"notesMask",Bounded70(1,4095)},{"guard44",Percent},{"chord44",Percent},{"blend44",Percent}
        }};
        return new object[]{
            Tool("vocal_notes","在当前人声轨读取单音、估算词位、气口候选和可选的同位置参考音高。start/end 为工程秒，单窗最多 60 秒。cursor 按音符分页。只返回位置和测量值，词位需核对。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"start",seconds},{"end",seconds},{"clipId",NumberId},
                    {"cursor",Bounded70(0,1000000)},{"referenceTrackId",NumberId}},"session","trackId"),
            Tool("vocal_preview","批量预览音高曲线、气口和本轨 Auto Tone。传 edits 或 tone。每条 pitch 的 midi、deltaCents、snap 三选一。curve 的点用工程秒。gain 用 gainDb 和可选 fadeMs。建议传入 vocal_notes 的 revision。无播放、无写入。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"revision",new {type="integer",minimum=0}},
                    {"edits",new {type="array",minItems=1,maxItems=64,items=gesture}},{"tone",tone}},"session","trackId"),
            Tool("vocal_apply","确认应用本次授权的最近一份人声精修预览。五分钟内有效，整组一次撤回，保留录音源。",false,
                new Map{{"session",Session},{"planId",new {type="string",maxLength=64}},{"confirm",new {type="boolean",@enum=new[]{true}}}},"session","planId","confirm")
        };
    }
}
