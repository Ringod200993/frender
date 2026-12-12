import {demo,session,login,logout,watch,get,put,patch,writeTogether,pushToken,remove,list,clearCollection,verifyAccount,deleteAccount,joinByInvite,revokeGroupInvite,watchDocument,transact} from './data.js?v=5';
import {vapidKey,apiOrigin} from './config.js';
import {defaults,ranks,categories,rank,reward,jstDate,themes,avatars,birthdayValue} from './player.js';

const view = document.querySelector('#view');
const dialog = document.querySelector('#dialog');
const account = document.querySelector('#account');
const notice = document.querySelector('#notice');
let player={...defaults}, claimed=new Set(), albumMonth, albumPage=0, albumShuffle, background='';
const playerPath=()=>own()+'/settings/player';
const updatePlayer=change=>transact([playerPath()],([saved])=>({
  writes:[[0,change({...defaults,...saved})]]
}));
const claimName=key=>key.replaceAll('/','__');
const validImage=image=>/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image||'')?image:'';

async function credit(key,source) {
  const scope=uid();
  const amount=await transact([playerPath(),own()+'/pointClaims/'+claimName(key),...(source?[source]:[])],([saved,claim,entry])=>{
    const current={...defaults,...saved};
    const date=jstDate();
    if (!source && (current.birthday!==date.slice(5) || key!=='birthday/'+date.slice(0,4))) return {writes:[],result:0};
    const task=key.startsWith('task/');
    if (source && (!entry || (!task && (entry.date>date || (entry.startAt && entry.startAt>Date.now()) || entry.confirmed===false)))) {
      throw new Error('予定の開始後に実施を記録できます。');
    }
    const writes=task?[[2,{done:!entry.done}]]:[];
    if (claim || (task && entry.done)) return {writes,result:0};
    const value=source?reward(entry.category,current.earned):100;
    writes.push([0,{...current,earned:current.earned+value}],[1,{amount:value}]);
    return {writes,result:value};
  });
  if (user?.uid===scope && amount) info('+'+amount+'pt 獲得しました');
}
let checkingBirthday=false;
function checkBirthday() {
  const date=jstDate();
  const key='birthday/'+date.slice(0,4);
  if (checkingBirthday || !user || player.birthday!==date.slice(5) || claimed.has(claimName(key))) return;
  checkingBirthday=true;
  credit(key).catch(fail).finally(()=>{checkingBirthday=false;});
}
window.addEventListener('focus',checkBirthday);
setInterval(checkBirthday,60000);

function eventCredit(entry,groupId) {
  const key='event/'+(groupId||'personal')+'/'+entry.id;
  if (claimed.has(claimName(key))) return '<small class="reward-done">✓ 実施済み</small>';
  if (entry.date>jstDate() || (entry.startAt && entry.startAt>Date.now())) return '';
  return button('実施した · +'+reward(entry.category,player.earned)+'pt','eventCredit',key);
}
const cities = {nagoya:'名古屋',toyota:'豊田',tokyo:'東京',osaka:'大阪',sapporo:'札幌',sendai:'仙台',fukuoka:'福岡',naha:'那覇'};
const dateKey = (y,m,d) => [y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
let day = today, month = today.slice(0,7), user, profile = {}, weather = null, weatherRequest = 0;
let tasks = [], personal = [], groups = [], requests = [];
let installPrompt, pushReady = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('./sw.js',import.meta.url)).catch(console.warn);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;render();});
const groupData = new Map();
let subscriptions = [], timer;
const esc = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const button = (label, action, id = '', style = '') => `<button type="button" class="${style}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const empty = label => `<p class="muted">${label}</p>`;
const option = (value,label,current) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`;
const input = (label,name,type='text',value='',extra='') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const titleInput = (label='タイトル') => input(label,'title','text','','required maxlength="80"');
const uid = () => user.uid;
const own = () => 'users/' + uid();
const displayName = () => profile.name || 'わたし';
const friendEntries = () => Object.entries(Object.fromEntries(requests.filter(r=>r.accepted).map(r=>
  r.from === uid() ? [r.to,r.toName] : [r.from,r.fromName])));
const activeGroups = () => groups.filter(g=>!g.deleting);
const groupOptions = () => activeGroups().map(g=>option(g.id,g.title)).join('');
const info = (message) => {
  notice.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(()=>{ notice.textContent=''; },4300);
};
navigator.serviceWorker?.addEventListener('message',event=>{
  if (event.data?.type==='frender-test-received' && event.source?.scriptURL===new URL('./sw.js',import.meta.url).href) {
    clearTimeout(timer);
    notice.textContent='テスト通知をこの端末で受信しました。';
  }
});
const fail = error => info(error.code === 'permission-denied' ? 'この操作の権限がありません。' : error.message || '通信に失敗しました。');
const add = (path,value) => put(path + '/' + crypto.randomUUID(),value);
const forGroup = id => groupData.get(id) || {events:[],photos:[]};
const events = () => [...personal,...activeGroups().flatMap(g=>forGroup(g.id).events.filter(e=>e.confirmed).map(e=>({...e,group:g.title,groupId:g.id})) )];
const manageable = (group,event) => event.owner===uid() || canManageGroup(group);
function groupById(id) {
  const group=groups.find(item=>item.id===id);
  if (!group) throw new Error('グループが見つかりません。');
  return group;
}
const memberName = id => id===uid() ? displayName()+'（自分）' :
  friendEntries().find(([friend])=>friend===id)?.[1] || 'ID '+id.slice(0,8)+'…';
const sorted = rows => [...rows].sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));

function rows(entries) {
  return sorted(entries).map(e=>`<div class="item"><span class="badge">${esc(e.group || categories[e.category] || '個人')}</span><strong>${esc(e.title)}</strong><br><small>${esc(e.date)} ${esc(e.time)}</small>  ${eventCredit(e,e.groupId)} ${e.groupId?button('コメント','discussion',e.groupId+'/events/'+e.id):''} ${manageable(groups.find(g=>g.id===e.groupId),e) ? button('予定を削除','deleteEvent',(e.groupId||'personal')+'/'+e.id,'danger') : ''}</div>`).join('') || empty('予定はまだありません。');
}
function installedMode() {
  return navigator.standalone===true || matchMedia('(display-mode: standalone)').matches;
}

const installHintKey='flender-install-hint-v1';
let installHintShown=false;

function showInstallHint() {
  if (installHintShown || installedMode()) return;
  try {
    if (localStorage.getItem(installHintKey)==='shown') return;
  } catch {
    // The in-memory flag keeps the hint once per page if storage is unavailable.
  }
  if (dialog.open) {
    dialog.addEventListener('close',showInstallHint,{once:true});
    return;
  }
  form('frenderをホーム画面に追加',
    empty('ホーム画面に追加すると、コメントや予定の通知を受け取る準備ができます。追加後、端末で通知の許可をオンにしてください。')+
    '<div class="actions">'+button('ホーム画面に追加','install','','primary')+
    button('今はしない','close')+'</div>');
  installHintShown=true;
  try {
    localStorage.setItem(installHintKey,'shown');
  } catch {
    // The hint has already been shown on this page.
  }
}

const pushIntroKey='frender-standalone-push-intro-v1';
let promptedUser;
function showStandalonePushIntro() {
  if (!installedMode() || !('Notification' in window)) return;
  const identity=user?.uid || 'guest';
  if (promptedUser===identity) return;
  const key=pushIntroKey+':'+identity;
  if (localStorage.getItem(key)==='done') return;
  if (dialog.open) {
    dialog.addEventListener('close',showStandalonePushIntro,{once:true});
    return;
  }
  promptedUser=identity;
  if (!user) {
    form('frenderの通知をオンにする',empty('Googleでログインすると、この端末に予定の通知を設定できます。')+
      '<div class="actions">'+button('Googleでログイン','login','','primary')+button('今はしない','close')+'</div>');
    return;
  }
  if (Notification.permission==='denied') {
    form('frenderの通知をオンにする',empty('端末の設定でfrenderの通知を許可してから、もう一度アプリを開いてください。'));
    return;
  }
  form('frenderの通知をオンにする',empty('予定の30分前と開始時刻、共有予定のコメントやリアクションを通知します。')+
    '<div class="actions">'+button('今はしない','close')+'</div>',async ()=>{
    await registerDevice();
    localStorage.setItem(key,'done');
  },'通知を許可する');
}

function home() {
  const level=rank(player.earned);
  const balance=player.earned-player.spent;
  return `${player.mission?'':`<section class="mission"><strong>初回ミッション</strong><small>仮予定を作成して、写真の壁紙を解放しよう</small></section>`}
    <div class="row home-title"><h1>ホーム ✦</h1><div class="actions">${button('壁紙','wallpapers')}${button('仮予定作成','proposal','','primary')}</div></div>
    <section class="hero profile-card"><div class="profile-top"><div><span class="rank rank-${level}">${ranks[level]}</span><h2>${esc(displayName())}</h2><div class="points">${balance}pt</div></div>
      <div class="profile-buttons">${button(esc(player.avatar),'profile','','avatar')}${button('友達追加','friends')}</div></div>
      <div class="progress-line"><small>${level===4?'最高ランク · 累計 '+player.earned+' pt':'次のランクまであと '+(100-player.earned%100)+' pt'}</small><progress max="100" value="${level===4?100:player.earned%100}"></progress></div>
    </section>
    <section class="panel"><div class="row"><h2>📝 課題・やること</h2>${button('＋ 追加','task')}</div>
    ${tasks.length ? sorted(tasks).map(t=>`<div class="row item"><div><span class="badge ${t.done?'done':''}">${esc(categories[t.category])}</span><strong>${esc(t.title)}</strong><br><small>${esc(t.date)} · ${t.done || claimed.has(claimName('task/'+t.id)) ? '記録済み' : '+' + reward(t.category,player.earned) + ' pt'}</small></div>${button(t.done?'完了を戻す':'完了','toggle',t.id)}</div>`).join('') : empty('まだ課題・やることがありません。')}</section>
    <section class="panel"><div class="row"><h2>今日の予定</h2>${button('仮予定作成','proposal','','primary')}</div>${rows(events().filter(e=>e.date === jstDate()))}</section>
    ${button('🎨 壁紙ショップ　›','wallpapers','','shop-banner')}`;
}
function calendar() {
  const [y,m] = month.split('-').map(Number);
  const dates = events();
  const weatherLabel = code => code === 0 ? '☀ 晴れ' : code < 4 ? '☁ くもり' : code < 50 ? '霧' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? '❄ 雪' : code >= 95 ? '雷雨' : '☂ 雨';
  const forecast = weather?.days?.map(d=>`<div><small>${esc(d.date.slice(5))}</small><br>${weatherLabel(d.code)}<br>${Math.round(d.high)}° / ${Math.round(d.low)}°</div>`).join('');
  let cells = '<span></span>'.repeat(new Date(y,m-1,1).getDay());
  for (let d=1;d<=new Date(y,m,0).getDate();d++) {
    const key = dateKey(y,m,d);
    cells += button(d+(dates.some(e=>e.date===key)?'<i></i>':''),'day',key,key===day?'active':'');
  }
  return `<section class="panel"><div class="row">${button('‹ 前月','month','-1')}<h2>${y}年${m}月</h2>${button('翌月 ›','month','1')}</div><div class="days">${[...'日月火水木金土'].map(d=>`<small>${d}</small>`).join('')}${cells}</div></section>
  <section class="panel"><div class="row"><h2>${esc(day)} の予定</h2><div class="actions">${button('＋ 予定追加','add')}</div></div>${rows(dates.filter(e=>e.date===day))}</section>
  <section class="panel"><div class="row"><h2>${profile.city ? esc(cities[profile.city])+'の天気' : '地域の天気'}</h2>${button('地域を設定','profile')}</div>${forecast ? '<div class="weather">'+forecast+'</div>' : empty(!profile.city?'プロフィールで地域を選んでください。':weather?.error || '読み込み中…')}</section>`;
}
function groupView() {
  const cards = groups.map(g=>{
    if (g.deleting) return g.owner===uid() ? `<section class="panel row"><strong>${esc(g.title)} · 削除中</strong>${button('削除を再開','deleteGroup',g.id,'danger')}</section>` : '';
    const items = sorted(forGroup(g.id).events).map(e=>{
      const votes = g.members.map(id=>e.votes[id]).filter(Boolean);
      const options = [['yes','○ 空いている'],['maybe','△ 未定'],['no','× 難しい']];
      return `<article class="item"><span class="badge">${e.confirmed?'確定':'仮予定'}</span><strong>${esc(e.title)}</strong><br><small>${esc(e.date)} ${esc(e.time)}</small>
        ${e.confirmed?eventCredit(e,g.id):''} ${button('コメント','discussion',g.id+'/events/'+e.id)} ${manageable(g,e)?button('予定を削除','deleteEvent',g.id+'/'+e.id,'danger'):''}
        ${e.confirmed?'':`<p><small>参加可 ${votes.filter(v=>v==='yes').length} · 未定 ${votes.filter(v=>v==='maybe').length} · 難しい ${votes.filter(v=>v==='no').length} · 未回答 ${g.members.length-votes.length}</small></p>
        <div class="actions">${options.map(([value,label])=>button(label,'vote',[g.id,e.id,value].join('/'),e.votes[uid()]===value?'primary':'')).join('')}${manageable(g,e)?button('確定する','confirm',g.id+'/'+e.id):''}</div>`}</article>`;
    }).join('');
    return `<section class="panel"><div class="row"><h2>${esc(g.title)}</h2><div class="actions">${button('空き日','availability',g.id)}${button('グループ管理','manageGroup',g.id)}${button('＋ 予定','groupEvent',g.id,'primary')}${button('＋ 仮予定','proposal',g.id)}</div></div><small>メンバー ${g.members.length}人 · ${g.owner===uid()?'あなたは管理者':'メンバー'}</small>${items || empty('日程の候補を追加してください。')}</section>`;
  }).join('');
  return `<div class="row"><h1>グループ・仮予定</h1>${button('＋ グループ作成','group','','primary')}</div><section class="panel row"><strong>💖 つながっている友達 ${friendEntries().length}人</strong>${button('IDで追加','friends')}</section>${cards || empty('グループを作って、みんなが空いている日を探そう。')}`;
}
async function availability(key) {
  const [id, month=currentAvailabilityMonth] = key.split('/');
  currentAvailabilityMonth=month;
  const group=groupById(id);
  const path='groups/'+id+'/availability';
  const records=await list(path,[['month','==',month]]);
  const shared=records.filter(record=>group.members.includes(record.owner));
  const myDays=shared.find(record=>record.owner===uid())?.busyDays;
  const [year,number]=month.split('-').map(Number);
  const cells=Array.from({length:new Date(year,number,0).getDate()},(_,index)=>{
    const day=index+1;
    const busy=shared.filter(record=>record.busyDays.includes(day)).length;
    const free=shared.length-busy;
    return '<div class="'+(busy?'busy':free===group.members.length?'free':'')+'"><strong>'+day+'</strong><small>'+
      (busy?busy+'人予定あり':free===group.members.length?'全員空き':free?free+'人空き':'—')+'</small></div>';
  }).join('');
  const monthLink=offset=>{const date=new Date(year,number-1+offset,1);return id+'/'+dateKey(date.getFullYear(),date.getMonth()+1,1).slice(0,7);};
  form('グループの空き日',`<div class="row">${button('‹','availability',monthLink(-1))}<strong>${esc(month)}</strong>${button('›','availability',monthLink(1))}</div>
    <p class="muted">共有済み ${shared.length} / ${group.members.length}人。予定名は共有されません。</p>
    <div class="availability-grid">${[...'日月火水木金土'].map(day=>'<small>'+day+'</small>').join('')}${'<span></span>'.repeat(new Date(year,number-1,1).getDay())}${cells}</div>
    <div class="actions">${button(myDays?'この月の共有を更新':'この月の予定のある日を共有','publishAvailability',id+'/'+month,'primary')}
    ${myDays?button('共有を取り消す','unpublishAvailability',id+'/'+month):''}</div>`);
}
let currentAvailabilityMonth=jstDate().slice(0,7);

function wallpapers() {
  const choices=Object.entries(themes).map(([id,[label,cost]])=>{
    const owned=!cost || player.unlocked.includes(id);
    return '<div class="item row"><span class="wallpaper-swatch" data-swatch="'+id+'"></span><strong>'+label+'</strong>'+
      (player.theme===id?'<small>使用中</small>':button(owned?'使う':cost+'ptで交換','chooseTheme',id))+'</div>';
  }).join('');
  form('壁紙ショップ',`<p>使えるポイント <strong>${player.earned-player.spent}pt</strong></p>`+choices+
    (player.mission?button('写真を壁紙にする','customWallpaper')+(background?button('保存した写真を使う','chooseTheme','custom'):''):
      empty('仮予定を作ると、写真を壁紙にできます。')));
}
function photosForMonth() {
  return activeGroups().flatMap(g=>forGroup(g.id).photos.filter(p=>p.date.startsWith(albumMonth)).map(p=>({...p,group:g.title,groupId:g.id})))
    .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
function memories() {
  const photos=photosForMonth();
  if (albumShuffle) photos.sort((a,b)=>(albumShuffle[a.id]??1)-(albumShuffle[b.id]??1));
  const pages=Math.max(1,Math.ceil(photos.length/4));
  albumPage=Math.min(albumPage,pages-1);
  const tiles=photos.slice(albumPage*4,albumPage*4+4).map(p=>`<article class="card album-tile">
    <button data-action="photoDetail" data-id="${esc(p.groupId+'/'+p.id)}"><img loading="lazy" alt="${esc(p.title)}" src="${validImage(p.image)}"><strong>${esc(p.title)}</strong></button></article>`);
  while (tiles.length<4) tiles.push(`<div class="photo-empty">${button('＋ 写真を追加','photo')}</div>`);
  return `<div class="row"><h1>思い出</h1>${button('＋ 思い出追加','photo','','primary')}</div>
    <section class="panel row">${button('‹','albumMonth','-1')}<strong>${esc(albumMonth.replace('-','年'))}月</strong>${button('›','albumMonth','1')}</section>
    <div class="photos">${tiles.join('')}</div><div class="row">${photos.length>1?button('シャッフル','shuffleAlbum'):''}
    ${albumPage?button('前の4枚','albumPage','-1'):''}${albumPage+1<pages?button('次の4枚','albumPage','1'):''}</div>`;
}
function render() {
  document.querySelector('#nav').hidden = !user;
  document.body.dataset.theme=player.theme;
  document.body.style.setProperty('--custom-wallpaper',player.theme==='custom'&&background?'url("'+background+'")':'none');
  account.innerHTML = demo ? '<small>デモ</small>' : user ? button('ログアウト','logout') : '';
  if (!user) {
    view.innerHTML = `<section class="hero"><div><h1>frender</h1><p>予定も、思い出も、友達と。</p>${button('Googleでログイン','login','','primary')}</div></section>`;
    return;
  }
  const page = location.hash.slice(1);
  document.querySelectorAll('[data-page]').forEach(link=>{
    if (link.dataset.page === (['calendar','groups','memories'].includes(page)?page:'home')) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  const views = {calendar,groups:groupView,memories};
  view.innerHTML = (Object.hasOwn(views,page) ? views[page] : home)();
}
function form(title, fields, handler, submit='保存する', destructive=false, keepOpen=false) {
  dialog.innerHTML = `<div class="row"><h2 id="dialog-title">${title}</h2>${button('閉じる','close')}</div><form>${fields}${handler?`<button class="${destructive?'danger':'primary'}" type="submit">${submit}</button>`:''}<p class="muted" role="status" data-error></p></form>`;
  dialog.setAttribute('aria-labelledby','dialog-title');
  if (!dialog.open) dialog.showModal();
  if (!handler) return;
  dialog.querySelector('form').onsubmit = async e=>{
    e.preventDefault();
    const target=e.currentTarget;
    const submitButton=target.querySelector('[type=submit]');
    submitButton.disabled=true;
    try { await handler(new FormData(target)); if (keepOpen) target.reset(); else dialog.close(); info(destructive?'操作が完了しました':'保存しました'); }
    catch(error) { target.querySelector('[data-error]').textContent=dialogError(error); }
    finally { submitButton.disabled=false; }
  };
}
function dialogError(error) {
  const messages={
    'permission-denied':'操作の権限がないか、他の端末で内容が変更されました。',
    'auth/popup-blocked':'Googleの確認画面がブロックされました。ポップアップを許可して再試行してください。ホーム画面から開いている場合は、SafariやChromeで開き直してください。',
    'auth/popup-closed-by-user':'本人確認が完了していません。確認画面で、現在ログインしているGoogleアカウントを選んでください。',
    'auth/user-mismatch':'現在ログインしているGoogleアカウントを選んでください。',
    'auth/requires-recent-login':'本人確認の有効期限が切れました。もう一度「Googleで本人確認して削除」を押してください。'
  };
  return messages[error.code] || error.message || '操作を完了できませんでした。';
}
function titleOf(data) {
  const value=String(data.get('title')).trim();
  if (!value) throw new Error('タイトルを入力してください。');
  return value;
}
function profileForm() {
  const [month,day]=player.birthday.split('-').map(Number);
  const numberSelect=(name,label,max,current)=>'<label>'+label+'<select name="'+name+'">'+option('','未設定')+
    Array.from({length:max},(_,index)=>option(index+1,index+1,current)).join('')+'</select></label>';
  form('プロフィール',input('表示名','name','text',displayName(),'required maxlength="30"')+
    '<div class="birthday-fields">'+numberSelect('birthMonth','誕生日の月',12,month)+numberSelect('birthDay','誕生日の日',31,day)+'</div>'+
    '<label>アバター<select name="avatar">'+avatars.map(avatar=>option(avatar,avatar,player.avatar)).join('')+'</select></label>'+
    `<label>天気を表示する地域<select name="city">${option('','未設定')}${Object.entries(cities).map(([key,label])=>option(key,label,profile.city)).join('')}</select></label><div class="account-danger">${pushReady?button('この端末の通知設定','device'):''} ${button('アカウントを削除','deleteAccount','','danger')}</div>`,async data=>{
      const name=String(data.get('name')).trim();
      if (!name) throw new Error('表示名を入力してください。');
      const next={name,city:data.get('city')};
      const birthday=birthdayValue(data.get('birthMonth'),data.get('birthDay'));
      await updatePlayer(()=>({birthday,avatar:data.get('avatar')}));
      await put(own(),next);
      profile=next;
      loadWeather();
      render();
    });
}
function friendsForm() {
  const pending=requests.filter(r=>!r.accepted && r.to===uid());
  form('友達追加・マイID',`<label>マイID<input readonly value="${esc(uid())}"></label>${button('IDをコピー','copy')}
    ${demo?empty('デモでは、この端末内だけに保存されます。'):''}
    ${pending.map(r=>`<div class="row item">${esc(r.fromName)}からの申請 ${button('承認','accept',r.id)}</div>`).join('')}
    ${friendEntries().map(([,name])=>`<div class="item">${esc(name)}</div>`).join('')}
    ${input('友達のID','friend','text','','required maxlength="128"')}`,async data=>{
    const to=String(data.get('friend')).trim();
    if (!/^[\w-]{1,128}$/.test(to)||to===uid()) throw new Error('相手のマイIDを確認してください。');
    await put('friends/'+uid()+'__'+to,{from:uid(),to,members:[uid(),to],fromName:displayName(),toName:'',accepted:false});
  },'友達申請を送る');
}

function startOf(entry) {
  const match=/^\s*(\d{1,2})[:：](\d{2})(?=\D|$)/.exec(entry.time||'');
  if (!match) return null;
  const value=Date.parse(entry.date+'T'+match[1].padStart(2,'0')+':'+match[2]+':00+09:00');
  return Number.isFinite(value)?value:null;
}
function notificationEntries(entry,path) {
  if (!Number.isInteger(entry.startAt)) return [];
  return [30,0].flatMap(offset=>{
    const due=entry.startAt-offset*60000;
    if (due<=Date.now()) return [];
    return [['automaticPush/'+path.split('/').at(-1)+'__'+offset,{path,due,offset}]];
  });
}
async function migrateEvent(entry,path) {
  if (demo || typeof entry.startAt==='number' || entry.confirmed===false) return;
  const startAt=startOf(entry);
  if (startAt===null || startAt<=Date.now()) return;
  await writeTogether([[path,{startAt}],...notificationEntries({startAt},path)]);
}
function migrateOwnedEvents(entries,prefix) {
  for (const entry of entries) {
    if (entry.owner===uid()) migrateEvent(entry,prefix+entry.id).catch(console.warn);
  }
}
async function groupNotificationSettings(id) {
  const group=groupById(id);
  const path=own()+'/groupNotifications/'+id;
  const current=await get(path);
  form('グループの通知設定','<h3>'+esc(group.title)+'</h3>'+
    '<label><input type="checkbox" name="enabled" '+(current?.enabled!==false?'checked':'')+'> このグループの通知を受け取る</label>'+
    empty('この設定は自分だけに適用されます。オフにすると、このグループの予定時刻とコメント・リアクションの通知が止まります。'),
    data=>put(path,{enabled:data.has('enabled')}));
}

function scheduleForm(mode, group='') {
  if (mode==='proposal' && !activeGroups().length) { groupForm(); return; }
  const select = mode === 'proposal' ? groupOptions() : option('','自分だけ') + groupOptions() +
    friendEntries().map(([id,name])=>option('friend:'+id,name+'と')).join('');
  form(mode==='proposal'?'仮予定を追加':'予定を追加', titleInput()+input('日付','date','date',day,'required')+
    input('開始時刻（任意・日本時間）','start','time')+
    input('メモ（任意）','note','text','','maxlength="70"')+
    `<label>予定の種類<select name="category">${Object.entries(categories).map(([value,label])=>option(value,label,'todo')).join('')}</select></label>`+
    `<label>共有先<select name="group">${select}</select></label>`, async data=>{
      const target=data.get('group');
      const date=data.get('date'), start=String(data.get('start')).trim(), note=String(data.get('note')).trim();
      const entry={owner:uid(),title:titleOf(data),date,category:data.get('category'),time:[start,note].filter(Boolean).join(' '),startAt:start?startOf({date,time:start}):null};
      const eventId=crypto.randomUUID();
      if (target.startsWith('friend:')) {
        const other=target.slice(7);
        const friend=friendEntries().find(([id])=>id===other);
        if (!friend) throw new Error('友達情報を確認してください。');
        const team=crypto.randomUUID();
        const path='groups/'+team+'/events/'+eventId;
        await writeTogether([['groups/'+team,{title:entry.title,owner:uid(),members:[uid(),other]}],
          [path,{...entry,confirmed:true,votes:{}}],...notificationEntries(entry,path)]);
      } else if (target) {
        const path='groups/'+target+'/events/'+eventId, confirmed=mode!=='proposal';
        await writeTogether([[path,{...entry,confirmed,votes:{}}],...(confirmed?notificationEntries(entry,path):[[playerPath(),{mission:true}]])]);
        if (!confirmed) location.hash='groups';
      } else {
        const path=own()+'/events/'+eventId;
        await writeTogether([[path,entry],...notificationEntries(entry,path)]);
      }
    });
  if (group) dialog.querySelector('[name=group]').value=group;
}
function groupForm() {
  form('グループを作成',titleInput('グループ名')+empty('招待したい友達を選択（最大4人）')+
    friendEntries().map(([id,name])=>`<label><input name="members" value="${esc(id)}" type="checkbox"> ${esc(name)}</label>`).join(''),async data=>{
      const members=data.getAll('members');
      if (members.length>4) throw new Error('招待は4人までです。');
      await add('groups',{title:titleOf(data),owner:uid(),members:[uid(),...members]});
      location.hash='groups';
    },'グループを作成');
}
async function compress(file) {
  if (!file?.size || file.size>16*1024*1024) throw new Error('16 MB以下の画像を選択してください。');
  const bitmap=await createImageBitmap(file).catch(()=>{throw new Error('読み込める画像を選択してください。');});
  try {
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for (const quality of [0.82,0.65,0.48,0.30]) {
      const url=canvas.toDataURL('image/jpeg',quality);
      if (url.length<=550000) return url;
    }
    throw new Error('画像が大きすぎます。');
  } finally { bitmap.close(); }
}

function confirmAction(title,message,handler) {
  form(title,empty(esc(message)),handler,title,true);
}
function canManageGroup(group) {
  return group?.owner===uid() || !!group?.admins?.includes(uid());
}
function chooseMember(label, ids) {
  return '<label>'+label+'<select name="member" required>'+option('','選択してください')+
    ids.map(id=>option(id,memberName(id))).join('')+'</select></label>';
}
function manageGroup(id) {
  const group=groupById(id);
  const owner=group.owner===uid();
  const lead=canManageGroup(group);
  const administrators=group.admins || [];
  const invitees=friendEntries().map(([key])=>key).filter(key=>!group.members.includes(key));
  const memberList=group.members.map(key=>'<div class="row item"><div>'+esc(memberName(key))+
    (key===group.owner?' <span class="badge">作成者</span>':administrators.includes(key)?' <span class="badge">管理者</span>':'')+
    '</div><div class="actions">'+(owner && key!==group.owner?
      button(administrators.includes(key)?'管理者を解除':'管理者にする','groupRole',id+'/'+key):'')+
    (lead && key!==group.owner && !administrators.includes(key) && key!==uid()?
      button('メンバーから外す','removeMember',id+'/'+key,'danger'):'')+'</div></div>').join('');
  form('グループ管理', '<h3>'+esc(group.title)+'</h3>'+button('自分の通知設定','groupNotificationSettings',id)+memberList+'<div class="actions account-danger">'+
    (lead?button('名前を変更','renameGroup',id)+(!demo?button('招待リンク','inviteLink',id):''):'')+
    (lead&&group.members.length<5&&invitees.length?button('友達を招待','inviteMember',id,'primary'):'')+
    (owner&&group.members.length>1?button('作成者の権限を引き継ぐ','transferGroup',id):'')+
    (owner?button('グループを削除','deleteGroup',id,'danger'):button('グループを退出','leaveGroup',id,'danger'))+'</div>');
}
async function leaveGroup(id, member=uid()) {
  const path='groups/'+id;
  const group=await get(path);
  if (!group?.members.includes(member)) return;
  const updates={members:group.members.filter(key=>key!==member)};
  if (member===uid() && group.admins?.includes(member)) updates.admins=group.admins.filter(key=>key!==member);
  await clearCollection(path+'/availability',[['owner','==',member]]);
  await patch(path,updates);
}
async function eraseGroup(id) {
  const path='groups/'+id;
  const group=await get(path);
  if (!group) return;
  if (!group.deleting) await patch(path,{deleting:true});
  if (group.inviteToken) {
    const invitation='groupInvites/'+group.inviteToken;
    if (await get(invitation)) await remove(invitation);
  }
  for (const collection of ['activity','followers','events','photos','availability']) await clearCollection(path+'/'+collection);
  await remove(path);
}
function accountDeletion() {
  const ownedGroups=groups.filter(g=>!g.deleting&&g.owner===uid()&&g.members.length>1);
  if (ownedGroups.length) {
    const transfers=ownedGroups.map(g=>'<div class="row item"><strong>'+esc(g.title)+'</strong>'+
      button('引き継ぎ先を選ぶ','transferGroup',g.id)+'</div>').join('');
    form('削除前にグループを引き継ぐ',
      empty('作成者になっているグループにほかのメンバーがいます。下のグループを引き継いでから、アカウントを削除してください。')+transfers);
    return;
  }
  form('アカウントを削除',empty('プロフィール、個人の予定・課題、友達一覧、通知設定と、参加中のグループへの自分の投稿・予定を削除します。退出済みグループの投稿は残ります。')+
    empty('ほかのメンバーがいるグループの作成者は、先に作成者の権限を引き継いでください。Googleアカウント自体は残ります。')+
    '<label><input type="checkbox" name="confirmDeletion" required> 削除後は元に戻せないことを確認しました</label>', async ()=>{
    const accountId=uid();
    const userPath=own();
    // Start the Google popup while the submit gesture is still active.
    await verifyAccount();
    const memberships=await list('groups',[['members','array-contains',accountId]],5000);
    if (memberships.some(g=>!g.deleting&&g.owner===accountId&&g.members.length>1)) {
      throw new Error('グループ管理から、ほかのメンバーに作成者の権限を引き継いでください。');
    }
    for (const group of memberships) {
      if (group.owner===accountId) {
        await eraseGroup(group.id);
        continue;
      }
      if (group.deleting) continue;
      const path='groups/'+group.id;
      for (const collection of ['events','photos']) {
        let entries;
        do {
          entries=await list(path+'/'+collection,[['owner','==',accountId]]);
          for (const entry of entries) {
            await clearDiscussion(group.id,collection,entry.id);
            await remove(path+'/'+collection+'/'+entry.id);
          }
        } while (entries.length===200);
      }
      for (const collection of ['activity','followers']) {
        await clearCollection(path+'/'+collection,[['owner','==',accountId]]);
      }
      await leaveGroup(group.id,accountId);
    }
    await clearCollection(userPath+'/events');
    await clearCollection(userPath+'/tasks');
    await clearCollection(userPath+'/groupNotifications');
    await clearCollection(userPath+'/settings');
    await clearCollection(userPath+'/pointClaims');
    await clearCollection('friends',[['members','array-contains',accountId]]);
    await clearCollection('pushQueue',[['owner','==',accountId]]);
    await remove('pushDevices/'+accountId);
    await remove(userPath);
    await deleteAccount();
  },'Googleで本人確認して削除',true);
}


function clearDiscussion(group, kind, id) {
  const path='groups/'+group;
  return Promise.all([
    clearCollection(path+'/activity',[['target','==',kind+'/'+id]]),
    kind==='events' && clearCollection(path+'/followers',[['target','==',id]])
  ]);
}
let stopDiscussion=()=>{};
dialog.addEventListener('close',()=>{stopDiscussion();stopDiscussion=()=>{};});
async function postActivity(group,kind,id,type,body) {
  const owner=uid(), now=Date.now(), key=crypto.randomUUID();
  const item={target:kind+'/'+id,kind,targetId:id,type,body,owner,actor:displayName(),createdAt:now};
  const entries=[['groups/'+group+'/activity/'+key,item]];
  if (kind==='events') entries.push(['activityQueue/'+key,{group,targetId:id,owner,createdAt:now}]);
  await writeTogether(entries);
}
function discussion(key) {
  const [group,kind,id]=key.split('/');
  const entry=forGroup(group)[kind]?.find(item=>item.id===id);
  if (!entry) throw new Error('予定または投稿が見つかりません。');
  stopDiscussion();
  const followPath='groups/'+group+'/followers/'+uid()+'__'+id;
  const fields='<h3>'+esc(entry.title)+'</h3><div class="actions">'+
    ['👍','❤️','🎉'].map(emoji=>button(emoji+' を送る','react',key+'/'+emoji)).join('')+
    (kind==='events'&&!demo?button('この予定の通知を設定','eventFollow',key):'')+
    '</div><div data-thread></div>'+input('コメント','comment','text','','required maxlength="500"');
  form('コメント・リアクション',fields,async data=>{
    const body=String(data.get('comment')).trim();
    if (!body) throw new Error('コメントを入力してください。');
    await postActivity(group,kind,id,'comment',body);
  },'コメントを送る',false,true);
  stopDiscussion=watch('groups/'+group+'/activity',[['target','==',kind+'/'+id]],items=>{
    const thread=dialog.querySelector('[data-thread]');
    if (!thread) return;
    thread.innerHTML=[...items].sort((a,b)=>a.createdAt-b.createdAt).map(item=>
      '<div class="row item"><div><strong>'+esc(item.actor)+'</strong><br>'+esc(item.body)+'</div>'+
      (manageable(groupById(group),item)?button('削除','deleteActivity',key+'/'+item.id,'danger'):'')+'</div>'
    ).join('')||empty('最初のコメントを送ってみましょう。');
  },fail);
  if (kind==='events'&&!demo) get(followPath).then(follow=>{
    const control=dialog.querySelector('[data-action="eventFollow"]');
    if (control && control.dataset.id===key) control.textContent=follow?'コメント・反応の通知をオフ':'コメント・反応の通知をオン';
  }).catch(fail);
}
async function registerDevice() {
  if (!pushReady) throw new Error('通知は現在接続準備中です。');
  const token=await pushToken(vapidKey);
  if (!token) throw new Error('端末の通知を登録できませんでした。');
  await put('pushDevices/'+uid(),{owner:uid(),token});
  return token;
}
async function inviteLink(id) {
  const path='groups/'+id;
  const group=await get(path);
  const token=group.inviteToken || crypto.randomUUID();
  if (!group.inviteToken) await writeTogether([[path,{inviteToken:token}],['groupInvites/'+token,{groupId:id,title:group.title}]]);
  const address=new URL(location.pathname,location.origin);
  address.searchParams.set('invite',token);
  form('グループ招待リンク',empty('このリンクを受け取った人は、ログインすると参加できます。参加できるのは最大5人です。')+
    '<label>招待リンク<input readonly value="'+esc(address.href)+'"></label>'+
    '<div class="actions">'+button('リンクをコピー','copyInvite',address.href,'primary')+button('リンクを無効化','revokeInvite',id,'danger')+'</div>');
}
async function openInvite() {
  const url=new URL(location.href);
  const token=url.searchParams.get('invite');
  if (!/^[a-f0-9-]{36}$/.test(token||'')) return;
  const invitation=await get('groupInvites/'+token);
  if (!invitation) { info('この招待リンクは無効です。'); return; }
  form('グループへの招待',empty('「'+esc(invitation.title)+'」に参加します。'),async ()=>{
    try {
      if (!groups.some(g=>g.id===invitation.groupId)) await joinByInvite(invitation.groupId,uid(),token);
    } catch (error) {
      if (error.code==='permission-denied') throw new Error('リンクが無効になったか、グループが定員に達しました。');
      throw error;
    }
    url.searchParams.delete('invite');
    url.hash='groups';
    history.replaceState(null,'',url);
    render();
  },'グループに参加');
}

const actions = {
  availability,wallpapers,
  publishAvailability:key=>{
    const [id,month]=key.split('/');
    const busyDays=[...new Set(events().filter(entry=>entry.date.startsWith(month)).map(entry=>Number(entry.date.slice(8))))].sort((a,b)=>a-b);
    const details=busyDays.length?busyDays.join('日、')+'日':'予定のある日はありません';
    form('予定のある日を共有',empty('共有される日 · '+details),async ()=>{
      await put('groups/'+id+'/availability/'+uid()+'__'+month,{owner:uid(),month,busyDays});
    },'共有する');
  },
  unpublishAvailability:async key=>{
    const [id,month]=key.split('/');
    await remove('groups/'+id+'/availability/'+uid()+'__'+month);
    await availability(key);
  },
  chooseTheme:async id=>{
    await updatePlayer(current=>{
      if (id==='custom' && current.mission && background) return {theme:id};
      if (!Object.hasOwn(themes,id)) throw new Error('この壁紙は選べません。');
      const [,cost]=themes[id];
      if (!cost || current.unlocked.includes(id)) return {theme:id};
      if (current.earned-current.spent<cost) throw new Error('ポイントが足りません。');
      return {theme:id,spent:current.spent+cost,unlocked:[...current.unlocked,id]};
    });
    dialog.close();
  },
  customWallpaper:()=>{
    if (!player.mission) return;
    form('写真の壁紙','<label>写真<input type="file" name="file" accept="image/*" required></label>',async data=>{
      await writeTogether([[own()+'/settings/background',{image:await compress(data.get('file'))}],[playerPath(),{theme:'custom'}]]);
    });
  },
  albumMonth:offset=>{
    const [year,month]=albumMonth.split('-').map(Number);
    const next=new Date(year,month-1+Number(offset),1);
    albumMonth=dateKey(next.getFullYear(),next.getMonth()+1,1).slice(0,7);
    albumPage=0;
    albumShuffle=null;
    render();
  },
  albumPage:offset=>{albumPage+=Number(offset);render();},
  shuffleAlbum:()=>{
    albumShuffle=Object.fromEntries(photosForMonth().map(photo=>[photo.id,Math.random()]));
    albumPage=0;
    render();
  },
  photoDetail:key=>{
    const [group,id]=key.split('/');
    const photo=forGroup(group).photos.find(item=>item.id===id);
    if (!photo) return;
    form(esc(photo.title),`<img class="photo-detail" src="${validImage(photo.image)}" alt="${esc(photo.title)}"><p>${esc(photo.date)} · ${esc(groupById(group).title)}</p>`+
      button('コメント','discussion',group+'/photos/'+id)+
      (manageable(groupById(group),photo)?button('投稿を削除','deletePhoto',key,'danger'):''));
  },

  discussion,
  react:async key=>{
    const [group,kind,id,emoji]=key.split('/');
    await postActivity(group,kind,id,'reaction',emoji);
  },
  deleteActivity:key=>{
    const [group,kind,id,item]=key.split('/');
    stopDiscussion();
    confirmAction('コメント・リアクションを削除','このコメント・リアクションを削除します。',async ()=>{
      await remove('groups/'+group+'/activity/'+item);
    });
  },
  device:async ()=>{
    form('この端末で通知を受け取る',
      empty('自分が作成した共有予定のコメント・リアクションを通知します。')+
      button('テスト通知を送る','testPush'),registerDevice,'通知を許可する');
  },
  testPush:async ()=>{
    const token=await registerDevice();
    await add('pushQueue',{owner:uid(),due:Date.now()+15000,token,test:true});
    dialog.close();
    info('テスト通知を予約しました。約1分で届きます。');
  },
  eventFollow:async key=>{
    const [group,,id]=key.split('/');
    const path='groups/'+group+'/followers/'+uid()+'__'+id;
    const current=await get(path);
    if (current) await remove(path);
    else {
      await registerDevice();
      await put(path,{owner:uid(),target:id});
    }
    const control=dialog.querySelector('[data-action="eventFollow"]');
    if (control && control.dataset.id===key) control.textContent=current?'コメント・反応の通知をオン':'コメント・反応の通知をオフ';
    info(current?'この予定の通知をオフにしました':'この予定の通知をオンにしました');
  },
  inviteLink,
  copyInvite:async link=>{await navigator.clipboard.writeText(link);info('招待リンクをコピーしました');},
  revokeInvite:id=>confirmAction('招待リンクを無効化','発行済みリンクから新しく参加できなくなります。今いるメンバーは変わりません。',revokeGroupInvite.bind(null,id)),


  manageGroup,groupNotificationSettings,
  deleteAccount:accountDeletion,
  renameGroup:id=>{
    const group=groupById(id);
    form('グループ名を変更',input('グループ名','title','text',group.title,'required maxlength="80"'),
      data=>patch('groups/'+id,{title:titleOf(data)}));
  },
  inviteMember:id=>{
    const group=groupById(id);
    const friends=friendEntries().map(([key])=>key).filter(key=>!group.members.includes(key));
    form('友達を招待',chooseMember('友達',friends),async data=>{
      const latest=await get('groups/'+id);
      const member=data.get('member');
      if (latest.members.includes(member)||latest.members.length>=5) throw new Error('招待先か人数を確認してください。');
      await patch('groups/'+id,{members:[...latest.members,member]});
    },'招待する');
  },
  groupRole:id=>{
    const [groupId,member]=id.split('/');
    const group=groupById(groupId);
    const hasRole=group.admins?.includes(member);
    confirmAction(hasRole?'管理者を解除する':'管理者にする',memberName(member)+(hasRole?
      'の管理権限を解除します。':'に、名前の変更、友達の招待、予定と投稿の管理権限を付与します。'),async ()=>{
      const latest=await get('groups/'+groupId);
      const admins=latest.admins||[];
      await patch('groups/'+groupId,{admins:hasRole?admins.filter(key=>key!==member):[...new Set([...admins,member])]});
    });
  },
  transferGroup:id=>{
    const group=groupById(id);
    form('作成者の権限を引き継ぐ',empty('引き継ぎ後、メンバーは続けられます。グループ削除や管理者の任命は新しい作成者が行えます。')+
      chooseMember('新しい作成者',group.members.filter(key=>key!==uid())),data=>patch('groups/'+id,{owner:data.get('member')}),'引き継ぐ',true);
  },
  removeMember:id=>{
    const [groupId,member]=id.split('/');
    confirmAction('メンバーから外す',memberName(member)+'はこのグループの予定と写真を見られなくなります。',()=>leaveGroup(groupId,member));
  },
  leaveGroup:id=>confirmAction('グループを退出','退出すると、共有の予定と写真を見られなくなります。投稿した内容はグループに残ります。',()=>leaveGroup(id)),
  deleteGroup:id=>confirmAction('グループを削除','「'+groupById(id).title+'」の共有予定・投稿・コメントをすべて削除します。元に戻すことはできません。',()=>eraseGroup(id)),
  deleteEvent:id=>{
    const [groupId,eventId]=id.split('/');
    const privateEvent=groupId==='personal';
    const event=(privateEvent?personal:forGroup(groupId).events).find(entry=>entry.id===eventId);
    if (!event) throw new Error('予定が見つかりません。');
    confirmAction('予定を削除','「'+event.title+'」を'+(privateEvent?'自分の':'メンバー全員の')+'予定から削除します。',async ()=>{
      if (!privateEvent) await clearDiscussion(groupId,'events',eventId);
      await remove((privateEvent?own():'groups/'+groupId)+'/events/'+eventId);
    });
  },
  deletePhoto:id=>{
    const [groupId,photoId]=id.split('/');
    const photo=forGroup(groupId).photos.find(entry=>entry.id===photoId);
    if (!photo) throw new Error('投稿が見つかりません。');
    confirmAction('投稿を削除','「'+photo.title+'」の写真を共有アルバムから削除します。',async ()=>{
      await clearDiscussion(groupId,'photos',photoId);
      await remove('groups/'+groupId+'/photos/'+photoId);
    });
  },

  install:async()=>{
    if (installPrompt) {
      const prompt=installPrompt;
      installPrompt=null;
      dialog.close();
      await prompt.prompt();
      return;
    }
    form('ホーム画面に追加',empty('iPhoneのSafariは共有メニューから「ホーム画面に追加」。その他の対応ブラウザではメニューの「アプリをインストール」から追加できます。'));
  },
  login:async ()=>{
    const initialized=await login();
    if (!initialized || user?.uid!==initialized.uid || profile.name) return;
    profile=initialized.profile;
    render();
  },
  logout,profile:profileForm,friends:friendsForm,group:groupForm,close:()=>dialog.close(),
  copy:async()=>{await navigator.clipboard.writeText(uid()); info('マイIDをコピーしました');},
  accept:async id=>{await patch('friends/'+id,{accepted:true,toName:displayName()});dialog.close();info('友達を追加しました');},
  add:()=>scheduleForm('event'),
  proposal:id=>scheduleForm('proposal',id),
  groupEvent:id=>scheduleForm('event',id),
  day:id=>{ day=id; render(); },
  month:id=>{
    const [y,m]=month.split('-').map(Number);
    const next=new Date(y,m-1+Number(id),1);
    day=dateKey(next.getFullYear(),next.getMonth()+1,1);
    month=day.slice(0,7);
    render();
  },
  task:()=>form('課題・やることを追加',titleInput()+input('日付','date','date',today,'required')+
    `<label>種類<select name="category">${Object.entries(categories).map(([value,label])=>option(value,label)).join('')}</select></label>`, data=>
    add(own()+'/tasks',{title:titleOf(data),category:data.get('category'),date:data.get('date'),done:false})),
  toggle:id=>credit('task/'+id,own()+'/tasks/'+id),
  eventCredit:key=>{
    const [,group,id]=key.split('/');
    return credit(key,(group==='personal'?own():'groups/'+group)+'/events/'+id);
  },
  vote:id=>{
    const [group,event,value]=id.split('/');
    return patch('groups/'+group+'/events/'+event,value,['votes',uid()]);
  },
  confirm:id=>{
    const [group,event]=id.split('/');
    const entry=forGroup(group).events.find(item=>item.id===event);
    if (!entry) throw new Error('予定が見つかりません。');
    const path='groups/'+group+'/events/'+event, startAt=entry.startAt??startOf(entry);
    form('予定を確定',empty('メンバー全員のカレンダーにこの日程を追加します。'),()=>
      writeTogether([[path,{confirmed:true,startAt}],...notificationEntries({startAt},path)]),'確定する');
  },
  photo:()=>{
    if (!activeGroups().length) {groupForm();return;}
    form('思い出を追加',titleInput('写真のタイトル')+input('日付','date','date',today,'required')+
      `<label>共有するグループ<select name="group">${groupOptions()}</select></label><label>写真<input type="file" name="photo" accept="image/*" required></label>`,
      async data=>add('groups/'+data.get('group')+'/photos',{owner:uid(),title:titleOf(data),date:data.get('date'),image:await compress(data.get('photo'))}));
  }
};
document.addEventListener('click',async e=>{
  const target=e.target.closest('button[data-action]');
  if (!target) return;
  target.disabled=true;
  try { await actions[target.dataset.action](target.dataset.id); } catch(error) { fail(error); }
  finally {target.disabled=false;}
});
window.addEventListener('hashchange',render);

async function loadWeather() {
  const request=++weatherRequest;
  weather=null;
  if (!profile.city) return;
  if (demo) {weather={error:'CloudflareとGASの設定後に予報を表示します。'};return;}
  try {
    const city=profile.city;
    const data=await fetch(apiOrigin+'/api/weather?city='+encodeURIComponent(city),{signal:AbortSignal.timeout(5000)})
      .then(response=>{
        if (!response.ok) throw new Error('Weather API unavailable');
        return response.json();
      }).catch(async ()=>{
        const locations={nagoya:[35.18,136.91],toyota:[35.08,137.16],tokyo:[35.68,139.76],osaka:[34.69,135.50],
          sapporo:[43.06,141.35],sendai:[38.27,140.87],fukuoka:[33.59,130.40],naha:[26.21,127.68]};
        const [latitude,longitude]=locations[city];
        const url=new URL('https://api.open-meteo.com/v1/forecast');
        url.search=new URLSearchParams({latitude,longitude,daily:'weather_code,temperature_2m_max,temperature_2m_min',
          timezone:'Asia/Tokyo',forecast_days:'7'});
        const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
        if (!response.ok) throw new Error('Forecast unavailable');
        const {daily}=await response.json();
        return {days:daily.time.map((date,i)=>({date,code:daily.weather_code[i],
          high:daily.temperature_2m_max[i],low:daily.temperature_2m_min[i]}))};
      });
    if (!Array.isArray(data.days)) throw new Error();
    if (request===weatherRequest) weather=data;
  } catch {if (request===weatherRequest) weather={error:'天気を取得できませんでした。'};}
  if (request===weatherRequest) render();
}
function syncGroups(list) {
  groups=list;
  for (const [id,state] of groupData) {
    if (!list.some(g=>g.id===id && !g.deleting)) {state.stop.forEach(stop=>stop());groupData.delete(id);}
  }
  for (const g of list) {
    if (g.deleting || groupData.has(g.id)) continue;
    const state={events:[],photos:[],stop:[]};
    groupData.set(g.id,state);
    for (const type of ['events','photos']) {
      state.stop.push(watch('groups/'+g.id+'/'+type,[],rows=>{state[type]=rows;if(type==='events') migrateOwnedEvents(rows,'groups/'+g.id+'/events/');render();},fail));
    }
  }
  render();
}
session(async next=>{
  subscriptions.forEach(stop=>stop());
  subscriptions=[];
  syncGroups([]);
  user=next;
  profile={};
  pushReady=false;
  tasks=[];personal=[];requests=[];
  player={...defaults};claimed=new Set();albumMonth=jstDate().slice(0,7);albumPage=0;albumShuffle=null;background='';
  ++weatherRequest;
  weather=null;
  dialog.close();
  render();
  if (!user) {
    showStandalonePushIntro();
    showInstallHint();
    return;
  }
  const current=user;
  subscriptions=[
    watchDocument(playerPath(),saved=>{player={...defaults,...saved};render();checkBirthday();},fail),
    watchDocument(own()+'/settings/background',saved=>{background=validImage(saved?.image);render();},fail),
    watch(own()+'/pointClaims',[],list=>{claimed=new Set(list.map(item=>item.id));render();},fail),
    watch(own()+'/tasks',[],list=>{tasks=list;render();},fail),
    watch(own()+'/events',[],list=>{personal=list;migrateOwnedEvents(list,own()+'/events/');render();},fail),
    watch('friends',[['members','array-contains',uid()]],list=>{requests=list;render();},fail),
    watch('groups',[['members','array-contains',uid()]],syncGroups,fail,true)
  ];
  pushReady=false;
  if (!demo && vapidKey) {
    fetch(apiOrigin+'/api/push-status').then(response=>response.json()).then(status=>{
      if (user!==current || status.enabled!==true) return;
      pushReady=true;
      render();
      showStandalonePushIntro();
    }).catch(()=>{});
  }
  try {
    const saved=await get(own());
    if (user!==current) return;
    if (saved) profile=saved;
    loadWeather();
    render();
    await openInvite();
  } catch(error) {fail(error);}
  if (user===current) {
    showInstallHint();
    showStandalonePushIntro();
  }
});
