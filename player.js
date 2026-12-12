export const ranks = ['ブロンズ','シルバー','ゴールド','プラチナ','ダイヤ'];
export const categories = {homework:'課題提出',todo:'やること・その他',test:'テスト・大会',play:'遊び',club:'部活'};
const rates = {homework:5,todo:1,test:10,play:2,club:1};
export const rank = total => Math.min(4,Math.floor(total/100));
export const reward = (category,total) => (rates[category] ?? 1)*(rank(total)+1);
export const jstDate = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
export const themes = {
  aurora:['オーロラ',0], white:['シンプルホワイト',0], beige:['韓国風ベージュ',80],
  sky:['青空',100], y2k:['Y2K',120], mint:['ミント',150]
};
export const avatars = ['🌷','🌸','🐱','🐰','🐻','🐥','🦋','🍓','🍒','⭐','🌙','🎀'];
export const defaults = {earned:0,spent:0,theme:'aurora',unlocked:[],birthday:'',avatar:'🌷',mission:false};
export function birthdayValue(month,day) {
  if (!month && !day) return '';
  if (!month || !day) throw new Error('誕生日の月と日を両方選んでください。');
  const date = new Date(Date.UTC(2000,Number(month)-1,Number(day)));
  if (date.getUTCMonth()+1!==Number(month)) throw new Error('誕生日の日付を確認してください。');
  return String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
