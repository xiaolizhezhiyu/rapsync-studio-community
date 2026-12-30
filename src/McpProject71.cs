using Map=System.Collections.Generic.Dictionary<string,object>;

// All input identities are scoped to the granted window. A target handle never
// accepts a desktop project id, a path, raw media or a remote address.
static partial class McpStdio {
    static object[] ProjectTools71(){
        var stamp=new {type="integer",minimum=0L,maximum=9007199254740991L};
        var label=new {type="string",minLength=1,maxLength=80};
        var confirm=new {type="boolean",@enum=new[]{true}};
        var page=Bounded70(0,100000);
        return new object[]{
            Tool("project_overview","查看当前工程的 revision、expected、待保存状态和可切换目标。仅在用户开启跟随时列出同窗口其他标签。每页 32 条。",true,
                new Map{{"session",Session},{"start",page}},"session"),
            Tool("project_versions","读取当前工程的版本时间线。首行是已保存的当前版本，restorable=true 的本机历史版本可恢复为副本。每页 32 条。",true,
                new Map{{"session",Session},{"start",page}},"session"),
            Tool("project_checkpoint","将当前编辑保存为命名快照，保留上一版。先查询 project_overview，原样传 revision 和 expected（尚未保存为 0）。",false,
                new Map{{"session",Session},{"revision",stamp},{"expected",stamp},{"name",label},{"confirm",confirm}},
                "session","revision","expected","name","confirm"),
            Tool("project_copy","复制当前编辑到独立本机工程，保留源工程、未保存状态和撤回栈。默认返回 targetId，open=true 时立即打开副本并更新会话。",false,
                new Map{{"session",Session},{"revision",stamp},{"expected",stamp},{"name",label},{"open",Flag},{"confirm",confirm}},
                "session","revision","expected","name","confirm"),
            Tool("project_restore","将可用历史版本恢复到新的本机副本，保留原工程和版本时间线。open=true 同时打开副本，随后重查 hepai_status。不下载云端版本。",false,
                new Map{{"session",Session},{"revision",stamp},{"expected",stamp},{"version",NumberId},{"name",label},{"open",Flag},{"confirm",confirm}},
                "session","revision","expected","version","name","confirm"),
            Tool("project_switch","切换至 project_overview 中的已授权标签或刚创建的副本。待保存时先做快照。成功后原 session 失效，须重新调用 hepai_status。",false,
                new Map{{"session",Session},{"revision",stamp},{"expected",stamp},{"targetId",new {type="string",minLength=1,maxLength=64}},{"confirm",confirm}},
                "session","revision","expected","targetId","confirm")
        };
    }
}
