export function FailureNotice({reason,onModels}:{reason:string;onModels:()=>void}){
 const auth=/\b401\b|authentication_error|invalid.{0,20}(api.?key|credential)|unauthorized/i.test(reason);
 const denied=/\b403\b|permission_denied|forbidden/i.test(reason),limited=/\b429\b|rate_limit|quota|insufficient.*balance/i.test(reason);
 const missing=/\b404\b|model_not_found|no_model/i.test(reason);
 const status=reason.match(/\b(401|403|404|429|5\d\d)\b/)?.[0];
 const category=auth?'API Key 无效':denied?'没有权限':limited?'额度不足或请求太频繁':missing?'模型不可用':'出错了';
 const message=auth?'模型服务拒绝了这个 API Key，请检查 Key 和服务地址是否正确。':denied?'这个账号没有使用该模型的权限。':limited?'额度用完了或请求太频繁，请检查账户余额或稍后再试。':missing?'找不到这个模型，请检查模型名称和服务地址。':'这次没有完成，你的消息还在。可以查看原因后重试。';
 return <div className="failure-notice" role="alert"><strong>{category}{status?' · '+status:''}</strong><p>{message}</p>{(auth||denied||limited||missing)&&<button className="text-button" onClick={onModels}>检查模型设置</button>}<details><summary>详细错误</summary><pre>{reason}</pre></details></div>;
}
