// Firebase Console → プロジェクトの設定 → ウェブアプリの構成
// null の場合は端末内のデモとして起動します。
export const firebaseConfig = {
  apiKey: "AIzaSyDehQsdBYzkfhc6gfhUaCO79gcxpawNE9Q",
  authDomain: "jk-scheduler.firebaseapp.com",
  projectId: "jk-scheduler",
  messagingSenderId: "128758905818",
  appId: "1:128758905818:web:8cca057e2562a34fc11ee3"
};

// 配点が決まったら数値を設定します。null は配点未定です。
export const points = { homework: null, todo: null, test: null, play: null };
export const vapidKey = "BL8Y2F2UIozsbEfrmrVqgGDGytY9dgUytM2XElI0dZdycwD-7KeRl3JQFS9m0wV39MbhWmb7ImflJfKQVSr6upQ";


export const apiOrigin = "https://flender-api.ringod1207.workers.dev";
