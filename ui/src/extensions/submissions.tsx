import type {ConversationController,UiState} from '../controller';
import type {SendView} from '../submissions';

function presentation(item:SendView,stoppedThrough:number,abortPending:boolean){
  const accepted=item.status?.accepted||!!item.intent?.receipt;
  if(item.durable==='saving')return {stage:'saving',label:'正在发送…',detail:'正在把这条消息保存到本机。'};
  if(item.durable==='failed')return {stage:'failed',label:'发送失败',detail:'消息没有发出去，草稿还在，可以检查后重新发送。'};
  if(item.durable==='unknown')return {stage:'unknown',label:'不确定是否已发送',detail:'点“重试”会检查这条消息的状态，不会重复发送。'};
  const progress=item.status?.submission;
  if(progress?.status==='done'||progress?.status==='unanswered')return {stage:'settled',label:progress.status==='done'?'已回复':'没有得到回复',detail:progress.reason?(({aborted:'已被停止',reset:'上下文已重置',turn_limit:'达到单轮上限',no_model:'还没有设置模型',model_error:'模型请求出错',faulted:'运行出错',restart_limit:'自动恢复次数已用完',interrupted:'运行被中断',nothing_to_answer:'没有需要回答的内容'} as Record<string,string>)[progress.reason]??'没有得到回复'):'这条消息已处理完。'};
  if(item.intent?.cancelled||item.intent&&item.intent.controlGeneration<=stoppedThrough){
    const interrupted=!!item.intent&&item.intent.controlGeneration<=stoppedThrough&&!abortPending;
    if(accepted&&!interrupted)return {stage:'stop-pending',label:'正在停止',detail:'已经请求停止，正在等待确认。这条消息不会被重新发送。'};
    return {stage:'stopped',label:accepted?'已停止':'已取消发送',detail:'这条消息不会再被发送。想继续的话，请发一条新消息。'};
  }
  if(!accepted&&item.intent?.sourceCancelled)return {stage:'stopped',label:'已取消发送',detail:'来源会话已停止，这条转交消息不会再发送。'};
  if(progress?.status==='placed')return {stage:'placed',label:'已送达',detail:'消息已进入会话，等待模型处理。'};
  if(progress?.status==='queued')return {stage:'queued',label:'排队中',detail:'前面还有任务，轮到时会自动处理。'};
  if(accepted)return {stage:'accepted',label:'已发送',detail:'消息已发出，正在等待处理结果。'};
  if(item.intent?.delivery==='uncertain'||item.error||item.busy)return {stage:'unknown',label:'不确定是否已发送',detail:'点“重试”会检查这条消息的状态，内容不变，也不会重复发送。'};
  return {stage:'pending',label:'等待发送',detail:item.status?.waiting?.message??'消息已保存在本机，条件满足后会自动发出。'};
}

export function SubmissionStatus({item,controller,state}:{item:SendView;controller:ConversationController;state:UiState}){
  const sends=state.submissions;
  const view=presentation(item,sends?.control?.stoppedThrough??0,!!sends?.control?.pendingAbort),accepted=item.status?.accepted||!!item.intent?.receipt;
  const retry=accepted?item.intent?.delivery!=='acknowledged':view.stage!=='stopped';
  return <div className="message-delivery" data-testid="submission-item" data-intent-id={item.intentId} data-stage={view.stage}>
    <details><summary><span className="delivery-dot" aria-hidden="true"/>{view.label}</summary><div className="disclosure-content"><p>{view.detail}</p><time dateTime={new Date(item.createdAt).toISOString()}>{new Date(item.createdAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time></div></details>
    {item.status?.waiting&&<p>{item.status.waiting.message}</p>}{item.error&&<p className="send-error" role="status">{item.error}</p>}
    {retry&&<button type="button" className="text-button" data-testid="retry-submission" disabled={item.busy||sends?.stopping} onClick={()=>void controller.retrySubmission(item.intentId)}>{accepted?'同步发送状态':'重试'}</button>}
  </div>;
}

export function SubmissionMessages({controller,state}:{controller:ConversationController;state:UiState}){
  const sends=state.submissions;if(!sends)return null;
  // Associate by the SDK's entry identity, never by matching user text.
  const unmatched=sends.items.filter(item=>!(state.history??[]).some(message=>message.id===item.status?.submission?.entryId)).slice().reverse();
  return <>{unmatched.map(item=><article className="message role-user submission-message" key={item.intentId}>
    <div className="message-label">你<span className="saved-label">{item.status?.submission?.entryId?'消息加载中':'刚刚发送'}</span></div>
    <p className="message-text">{item.preview.text||'（附件）'}{item.preview.attachmentCount>0?` · ${item.preview.attachmentCount} 个附件`:''}</p>
    <SubmissionStatus item={item} controller={controller} state={state}/>
  </article>)}</>;
}

export function SubmissionControlStatus({controller,state}:{controller:ConversationController;state:UiState}){
  const sends=state.submissions;if(!sends)return null;
  const stoppedThrough=sends.control?.stoppedThrough??0;
  const status=sends.stopStatus?.control.version===sends.control?.version?sends.stopStatus:undefined;
  const showStop=sends.stopping||sends.stopError||sends.control?.pendingAbort||status&&status.externalPending>0||sends.control&&sends.control.generation<=stoppedThrough;
  const stopLabel=sends.stopping?'正在停止…':sends.control&&stoppedThrough>0?(sends.control.pendingAbort?'正在停止，等待确认…':status?.phase==='external-unconfirmed'?'会话已停止，正在确认外部命令是否也已结束':status?.phase==='stopped'?'会话已停止，相关命令也已结束':'会话已停止'):'停止请求没有得到确认，可以再试一次';
  return <>
    {(showStop||sends.error)&&<article className="message role-system activity-message" role="status">
      {showStop&&<p data-testid="stop-status">{stopLabel}{sends.stopError&&<span className="send-error">{sends.stopError}</span>}</p>}
      {sends.error&&<p className="send-error">{sends.error}</p>}
    </article>}
    {(sends.items.length>0||sends.error||showStop)&&<div className="message-status-actions"><button className="text-button" data-testid="refresh-submissions" onClick={()=>void controller.refreshSubmissions()} disabled={sends.loading}>刷新状态</button>{sends.next&&<button className="text-button" onClick={()=>void controller.refreshSubmissions(sends.next)} disabled={sends.loading}>更早的发送</button>}</div>}
  </>;
}

export function SendStates({controller,state}:{controller:ConversationController;state:UiState}){
  return <><SubmissionMessages controller={controller} state={state}/><SubmissionControlStatus controller={controller} state={state}/></>;
}
