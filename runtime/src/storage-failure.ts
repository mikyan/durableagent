export type StorageFailure={domain:'sdk';code:'STORAGE_CAPACITY'|'STORAGE_CORRUPT'|'STORAGE_VERSION_UNSUPPORTED'|'STORAGE_MIGRATION_FAILED'|'STORAGE_WRITE_FAILED';message:string;retained:true;retry:'free-space'|'compatible-version'|'diagnose'};
/** Inspect bounded platform/SDK error metadata only to classify; never publish raw SQL or values. */
export function storageFailure(error:unknown):StorageFailure|undefined {
  const parts:string[]=[];const seen=new Set<unknown>();const pending=[error];
  while(pending.length&&parts.length<8){const item=pending.shift();if(!item||typeof item!=='object'||seen.has(item))continue;seen.add(item);const value=item as {code?:unknown;message?:unknown;cause?:unknown;errors?:unknown};parts.push(String(value.code??'').slice(0,120)+' '+String(value.message??'').slice(0,1000));pending.push(value.cause);if(Array.isArray(value.errors))pending.push(...value.errors.slice(0,4));}
  const detail=parts.join(' ');
  if(/SQLITE_FULL|database or disk is full|ENOSPC/i.test(detail))return {domain:'sdk',code:'STORAGE_CAPACITY',message:'手机存储空间不足，这次没保存上。已有内容都保留着，清理空间后重试即可。',retained:true,retry:'free-space'};
  if(/SQLITE_CORRUPT|SQLITE_NOTADB|database disk image is malformed|not a database/i.test(detail))return {domain:'sdk',code:'STORAGE_CORRUPT',message:'会话数据损坏，已暂停运行。请不要清除应用数据，以便排查。',retained:true,retry:'diagnose'};
  if(/APP_FORMAT_UNSUPPORTED|newer (?:than supported|version)|requires migration from version|scope.*mismatch|history.*mismatch|fork.*mismatch/i.test(detail))return {domain:'sdk',code:'STORAGE_VERSION_UNSUPPORTED',message:'会话数据版本不兼容，已暂停运行，原数据都保留着。请更新应用；草稿仍可查看。',retained:true,retry:'compatible-version'};
  if(/APP_MIGRATION_INVALID|migration.*(?:failed|invalid|interrupted)/i.test(detail))return {domain:'sdk',code:'STORAGE_MIGRATION_FAILED',message:'会话数据升级没有完成，已暂停运行。数据都还在，请不要卸载，更新应用后重试。',retained:true,retry:'compatible-version'};
  if(/SQLITE_IOERR|SQLITE_READONLY|disk I\/O error|read-only database|EIO/i.test(detail))return {domain:'sdk',code:'STORAGE_WRITE_FAILED',message:'保存失败，已有内容都还在。请检查手机存储后重试。',retained:true,retry:'diagnose'};
}
