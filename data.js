import {firebaseConfig} from './config.js';

export const demo = !firebaseConfig;
let sdk, auth, db, appInstance;
if (!demo) {
  const base = 'https://www.gstatic.com/firebasejs/11.10.0/';
  const [app, authentication, firestore] = await Promise.all(
    ['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(file => import(base + file))
  );
  sdk = {...authentication, ...firestore};
  appInstance = app.initializeApp(firebaseConfig);
  auth = sdk.getAuth(appInstance);
  db = sdk.getFirestore(appInstance);
}

const demoKey = 'plan-biyori-v1';
function local() { return JSON.parse(localStorage.getItem(demoKey) || '{}'); }
export function session(onChange) {
  if (demo) {
    onChange({uid:'demo', displayName:'ゲスト'});
    return;
  }
  sdk.onAuthStateChanged(auth, onChange);
}
export async function login() {
  const credential=await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider());
  if (!sdk.getAdditionalUserInfo(credential)?.isNewUser) return null;
  const {uid,displayName}=credential.user;
  const name=displayName?.trim().slice(0,30).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
  if (!name) return null;
  const ref=sdk.doc(db,'users',uid);
  const initialProfile=await sdk.runTransaction(db,async transaction=>{
    const existing=await transaction.get(ref);
    if (existing.exists()) return existing.data();
    const defaults={name,city:''};
    transaction.set(ref,defaults);
    return defaults;
  });
  return {uid,profile:initialProfile};
}
export function logout() { return sdk.signOut(auth); }
export function watch(path, filters, next, fail, waitForCommit=false) {
  if (!demo) {
    const query = sdk.query(sdk.collection(db, path), ...filters.map(args => sdk.where(...args)));
    return sdk.onSnapshot(query, {includeMetadataChanges:waitForCommit}, snapshot => {
      // A new group's child listeners require the parent to exist on the server.
      if (waitForCommit && snapshot.metadata.hasPendingWrites) return;
      next(snapshot.docs.map(doc => ({...doc.data(), id:doc.id})));
    }, fail);
  }
  const read = () => next(Object.entries(local()).filter(([key, value]) =>
    key.slice(0,key.lastIndexOf('/')) === path && filters.every(([field, op, expected]) =>
      op === 'array-contains' ? value[field]?.includes(expected) : value[field] === expected
    )).map(([key,value]) => ({...value,id:key.split('/').at(-1)})));
  read();
  window.addEventListener('storage',read);
  return () => window.removeEventListener('storage',read);
}
export async function get(path) {
  if (demo) return local()[path] ?? null;
  return (await sdk.getDoc(sdk.doc(db,path))).data() ?? null;
}
export async function put(path, value) {
  if (!demo) return sdk.setDoc(sdk.doc(db,path),value);
  const data = local();
  data[path] = value;
  localStorage.setItem(demoKey, JSON.stringify(data));
  window.dispatchEvent(new Event('storage'));
}
export async function writeTogether(entries) {
  if (!demo) {
    const batch = sdk.writeBatch(db);
    for (const [path,value] of entries) batch.set(sdk.doc(db,path),value,{merge:true});
    return batch.commit();
  }
  const data = local();
  for (const [path,value] of entries) data[path] = {...data[path], ...value};
  localStorage.setItem(demoKey,JSON.stringify(data));
  window.dispatchEvent(new Event('storage'));
}
export async function patch(path, updates, field = null) {
  if (!demo) {
    const ref = sdk.doc(db,path);
    return field ? sdk.updateDoc(ref,new sdk.FieldPath(...field),updates) : sdk.updateDoc(ref,updates);
  }
  const value = await get(path);
  if (!value) throw new Error('データが見つかりません。');
  if (field) return put(path,{...value,[field[0]]:{...value[field[0]],[field[1]]:updates}});
  return put(path,{...value,...updates});
}

export async function pushToken(vapidKey) {
  if (demo || !vapidKey) throw new Error('Web Pushの設定が必要です。');
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('この端末では、対応するブラウザで開くかホーム画面に追加してください。');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('ブラウザで通知の許可が必要です。');
  const messaging = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js');
  if (!await messaging.isSupported()) throw new Error('このブラウザはWeb Pushに対応していません。');
  const serviceWorkerRegistration = await navigator.serviceWorker.getRegistration(new URL('./',import.meta.url).href);
  if (!serviceWorkerRegistration?.active) throw new Error('アプリを再読み込みしてからお試しください。');
  return messaging.getToken(messaging.getMessaging(appInstance), {vapidKey,serviceWorkerRegistration});
}
export async function remove(path) {
  if (!demo) return sdk.deleteDoc(sdk.doc(db,path));
  const data = local();
  delete data[path];
  localStorage.setItem(demoKey,JSON.stringify(data));
  window.dispatchEvent(new Event('storage'));
}

export async function list(path, filters = [], maximum = 200) {
  if (demo) {
    return Object.entries(local()).filter(([key, value]) =>
      key.slice(0, key.lastIndexOf('/')) === path && filters.every(([field, op, expected]) =>
        op === 'array-contains' ? value[field]?.includes(expected) : value[field] === expected
      )).slice(0, maximum).map(([key, value]) => ({...value,id:key.split('/').at(-1)}));
  }
  const query = sdk.query(sdk.collection(db,path), ...filters.map(args=>sdk.where(...args)), sdk.limit(maximum));
  const snapshot = await sdk.getDocsFromServer(query);
  return snapshot.docs.map(record=>({...record.data(),id:record.id}));
}

export async function clearCollection(path, filters = []) {
  let records;
  do {
    records = await list(path, filters);
    if (demo) {
      const data = local();
      for (const record of records) delete data[path+'/'+record.id];
      localStorage.setItem(demoKey,JSON.stringify(data));
      window.dispatchEvent(new Event('storage'));
    } else if (records.length) {
      const batch = sdk.writeBatch(db);
      for (const record of records) batch.delete(sdk.doc(db,path+'/'+record.id));
      await batch.commit();
    }
  } while (records.length === 200);
}

export async function verifyAccount() {
  if (!demo) await sdk.reauthenticateWithPopup(auth.currentUser,new sdk.GoogleAuthProvider());
}

export async function deleteAccount() {
  if (!demo) {
    await sdk.deleteUser(auth.currentUser);
    return;
  }
  localStorage.removeItem(demoKey);
  location.reload();
}

export function joinByInvite(groupId, userId, token) {
  if (demo) throw new Error('招待リンクはFirebase接続時に使えます。');
  return sdk.updateDoc(sdk.doc(db,'groups/'+groupId),{
    members:sdk.arrayUnion(userId),joinProof:token
  });
}

export async function revokeGroupInvite(groupId) {
  const path='groups/'+groupId;
  const group=await get(path);
  if (!group?.inviteToken) return;
  if (demo) {
    await patch(path,{inviteToken:''});
    await remove('groupInvites/'+group.inviteToken);
    return;
  }
  const batch=sdk.writeBatch(db);
  batch.delete(sdk.doc(db,'groupInvites',group.inviteToken));
  batch.update(sdk.doc(db,path),{inviteToken:sdk.deleteField(),joinProof:sdk.deleteField()});
  await batch.commit();
}



export function watchDocument(path,next,fail) {
  if (!demo) return sdk.onSnapshot(sdk.doc(db,path),snapshot=>next(snapshot.data()),fail);
  const read=()=>next(local()[path]);
  read();
  window.addEventListener('storage',read);
  return ()=>window.removeEventListener('storage',read);
}

export async function transact(paths,change) {
  if (!demo) {
    const refs=paths.map(path=>sdk.doc(db,path));
    return sdk.runTransaction(db,async transaction=>{
      const records=await Promise.all(refs.map(ref=>transaction.get(ref)));
      const {writes,result}=change(records.map(record=>record.data()));
      for (const [index,data] of writes) transaction.set(refs[index],data,{merge:true});
      return result;
    });
  }
  const data=local();
  const {writes,result}=change(paths.map(path=>data[path]));
  for (const [index,updates] of writes) data[paths[index]]={...data[paths[index]],...updates};
  localStorage.setItem(demoKey,JSON.stringify(data));
  window.dispatchEvent(new Event('storage'));
  return result;
}
