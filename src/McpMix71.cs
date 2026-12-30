using System;
using Map=System.Collections.Generic.Dictionary<string,object>;

// Every draft is scoped to the foreground project grant. Renderers exchange
// bounded numeric reports only, never PCM, file handles or executable code.
static partial class McpStdio {
    static object[] MixTools71(){
        var time=new {type="number",minimum=0,maximum=3600};
        var handle=new {type="string",minLength=1,maxLength=72};
        var revision=new {type="integer",minimum=0};
        var refGain=new {type="number",minimum=-24,maximum=12};
        var window=new {type="object",additionalProperties=false,required=new[]{"start","end"},properties=new {start=time,end=time}};
        var op=new {type="object",additionalProperties=false,required=new[]{"op"},properties=new {
            op=new {type="string",@enum=new[]{"add","set","move","remove","clear","chain","strip","inherit"}},
            index=Bounded70(0,15),to=Bounded70(0,15),deviceId=handle,
            type=new {type="string",minLength=1,maxLength=36},enabled=Flag,
            @params=new {type="object",maxProperties=32,additionalProperties=new {type="number"}},
            name=new {type="string",minLength=1,maxLength=48},mix=Percent,
            output=new {type="number",minimum=-18,maximum=6},
            volume=new {type="number",minimum=0,maximum=1.5},
            pan=new {type="number",minimum=-100,maximum=100},fxBypass=Flag
        }};
        return new object[]{
            Tool("rack_catalog","内置效果器目录。指定 type 获取该设备各旋钮的范围、步长和枚举。只读，不加载外部插件。",true,
                new Map{{"session",Session},{"type",handle}},"session"),
            Tool("rack_get","读轨道的实际效果链、旁通、推杆和分段来源。可指定 at 秒或候选 planId。设备 index 从零开始。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"at",time},{"planId",handle}},"session","trackId"),
            Tool("rack_preview","顺序预览整组操作。add 需 type，可选 index 插入；set、move、remove 用 index 或 deviceId，move 另给 to。chain 调整名称、mix、output，strip 调 volume、pan、fxBypass。clear 清空，inherit 恢复跟随。basePlanId 可接修音或混音预览，返回新 planId，使用 mix_compare 验证再 mix_commit。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"at",time},{"revision",revision},{"basePlanId",handle},
                    {"operations",new {type="array",minItems=1,maxItems=48,items=op}}},"session","trackId","operations"),
            Tool("mix_render","本机静默渲染，返回响度、真峰值、声像、频段和动态。stage 为 dry 剪辑干声、track 效果后单轨或 mix 排除导音的最终混音。起止用工程秒，最多 120 秒。候选需同时提供 trackId、planId。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"start",time},{"end",time},{"planId",handle},
                    {"stage",new {type="string",@enum=new[]{"dry","track","mix"}}}},"session","stage"),
            Tool("mix_compare","同时间窗 A/B 复测。可把当前轨或 againstPlanId 与候选 planId 比较，也可单独对比参考轨。includeMix 同时检查最终混音。每次最多 120 秒。参考使用剪辑后原始声及指定增益，不受静音影响。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"start",time},{"end",time},{"planId",handle},{"againstPlanId",handle},
                    {"referenceTrackId",NumberId},{"referenceGainDb",refGain},{"includeMix",Flag}},"session","trackId"),
            Tool("mix_match","对同一时段的独立参考人声分段试算，反复离线渲染，保留误差更小的方案并校验叠伴奏峰值。可传起止秒或至多八个有序 sections，总跨度不超过 90 秒。默认按演唱段落划分。可继承 basePlanId，确认后用 mix_commit 写入。",true,
                new Map{{"session",Session},{"trackId",NumberId},{"referenceTrackId",NumberId},{"referenceGainDb",refGain},
                    {"revision",revision},{"start",time},{"end",time},{"basePlanId",handle},{"passes",Bounded70(1,4)},
                    {"sections",new {type="array",items=window,minItems=1,maxItems=8}}},"session","trackId","referenceTrackId"),
            Tool("mix_commit","确认并一次写入五分钟内 rack_preview 或 mix_match 的候选，包含其继承的调整，可整组撤回。有对比记录时默认在写入后复测并返回 verification。verifyRender=true 要求已有对比，false 跳过复测。applied=true 后请勿重复提交。",false,
                new Map{{"session",Session},{"planId",handle},{"confirm",Flag},{"verifyRender",Flag}},"session","planId","confirm"),
            Tool("mix_discard","释放本次会话中的一个临时混音候选，不修改工程。",true,
                new Map{{"session",Session},{"planId",handle}},"session","planId"),
            Tool("redo","重做本授权刚撤回的 AI 编辑。不会重做手动操作。",false,new Map{{"session",Session}},"session")
        };
    }
}
