import type {ConversationController,UiState} from '../controller';
import '../models.css';

export default function TermuxSettings({controller,state}:{controller:ConversationController;state:UiState}){
  const execution=state.execution??controller.execution.view();
  return <div className="settings-scroll" data-testid="termux-page"><div className="settings-content termux-settings">
    <div className="provider-detail-heading"><span className="provider-symbol termux-symbol" aria-hidden="true">›_</span><div><h2>Termux</h2><p>让 Agent 在手机上运行命令</p></div><span className={`provider-state ${execution.connected?'configured':''}`}>{execution.connecting?'连接中':execution.connected?'已连接':'未连接'}</span></div>
    <p className="settings-hint">只需设置一次。之后 Agent 要运行命令时，会自动在后台启动 Termux。</p>
    {execution.error&&<p className="settings-error" role="alert">{execution.error}</p>}
    {execution.notice&&<p className="settings-notice" role="status">{execution.notice}</p>}
    <section className="settings-section"><h2>1. 安装 Termux</h2><p>已经装过 Termux 就跳过这一步，不用重装。</p>
      <div className="termux-source-actions"><button className="secondary-button" disabled={!!execution.openingSource} onClick={()=>void controller.execution.openDownload('github')}>从 GitHub 下载 ↗</button><button className="secondary-button" disabled={!!execution.openingSource} onClick={()=>void controller.execution.openDownload('fdroid')}>从 F-Droid 下载 ↗</button></div>
      <details className="termux-compatibility"><summary>支持哪些版本？</summary><div className="disclosure-content"><p>支持 GitHub 和 F-Droid 上的官方 Termux，不限版本。Google Play 上的版本暂不支持。</p><p>GitHub 版第一次连接时需要联网确认是官方安装包，之后可以离线使用。</p><p>请不要为了连接而卸载、清空 Termux，或换一个渠道覆盖安装，否则 Termux 里的数据会丢失。</p></div></details>
    </section>
    <section className="settings-section"><h2>2. 在 Termux 里运行设置命令</h2><p>先打开一次 Termux，等它初始化完成。然后点下面的按钮复制命令，到 Termux 里粘贴并回车。</p><button className="secondary-button" disabled={execution.copying} onClick={()=>void controller.execution.copySetup()}>{execution.copying?'正在复制…':'复制设置命令'}</button></section>
    <section className="settings-section"><h2>3. 连接</h2><p>回到这里点“连接 Termux”。系统询问是否允许本应用使用 Termux 时，选择“允许”。</p><button className="primary-button" disabled={execution.connecting} onClick={()=>void controller.execution.connect()}>{execution.connecting?'正在连接 Termux…':'连接 Termux'}</button></section>
  </div></div>;
}
