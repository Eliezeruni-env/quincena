import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const today = () => new Date().toLocaleDateString('sv-SE');
export const periodOf = (date = today()) => `${date.slice(0,7)}-${Number(date.slice(8)) <= 15 ? '01' : '16'}`;
const fail = msg => { throw new Error(msg); };
const str = (v, label, max=150) => { const s=String(v??'').trim(); if(!s || s.length>max) fail(`${label}: dato obligatorio (máximo ${max} caracteres).`); return s; };
const money = (v, zero=false) => { const n=Number(v); if(!Number.isFinite(n)||n<0||(!zero&&n===0)||n>100000000||Math.abs(n*100-Math.round(n*100))>0.00001) fail('Introduce un monto válido, con hasta dos decimales.'); return Math.round(n*100); };
const date = v => { const s=str(v,'Fecha',10); if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s) fail('Fecha inválida.'); return s; };
const choice=(v, options)=>options.includes(v)?v:fail('Opción inválida.');
const nextDate=(s,freq)=>{ const d=new Date(s+'T12:00:00Z'); if(freq==='semanal'||freq==='quincenal'){d.setUTCDate(d.getUTCDate()+(freq==='semanal'?7:14));}else{const day=d.getUTCDate(); d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));}return d.toISOString().slice(0,10);};

export function openDatabase(path) {
  if(path!==':memory:') mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path); db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,opening INTEGER NOT NULL CHECK(opening>=0));
  CREATE TABLE IF NOT EXISTS tx(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('income','expense','transfer')),account TEXT NOT NULL REFERENCES accounts(id),destination TEXT REFERENCES accounts(id),amount INTEGER NOT NULL CHECK(amount>0),category TEXT NOT NULL,note TEXT NOT NULL,date TEXT NOT NULL,linked TEXT,created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,period TEXT NOT NULL,account TEXT NOT NULL REFERENCES accounts(id),category TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>=0),UNIQUE(period,account,category));
  CREATE TABLE IF NOT EXISTS debts(id TEXT PRIMARY KEY,name TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),due TEXT NOT NULL,note TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS goals(id TEXT PRIMARY KEY,name TEXT NOT NULL,target INTEGER NOT NULL CHECK(target>0),account TEXT NOT NULL REFERENCES accounts(id),saved INTEGER NOT NULL DEFAULT 0 CHECK(saved>=0 AND saved<=target),due TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS wishes(id TEXT PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>0),priority TEXT NOT NULL,due TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending');
  CREATE TABLE IF NOT EXISTS recurring(id TEXT PRIMARY KEY,name TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),account TEXT NOT NULL REFERENCES accounts(id),category TEXT NOT NULL,due TEXT NOT NULL,frequency TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS period_funds(period TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),amount INTEGER NOT NULL CHECK(amount>0),applied INTEGER NOT NULL DEFAULT 0 CHECK(applied IN (0,1)));
  CREATE TABLE IF NOT EXISTS categories(name TEXT PRIMARY KEY); INSERT OR IGNORE INTO categories VALUES ('Alimentación'),('Transporte'),('Vivienda'),('Servicios'),('Salud'),('Entretenimiento'),('Educación'),('Deudas'),('Salario'),('Otros');`);
  const all=(sql,...args)=>db.prepare(sql).all(...args), one=(sql,...args)=>db.prepare(sql).get(...args), run=(sql,...args)=>db.prepare(sql).run(...args);
  const account=id=>one('SELECT * FROM accounts WHERE id=?',String(id))||fail('Selecciona una cuenta existente.');
  const balance=id=>{const a=account(id);return a.opening+one(`SELECT COALESCE(SUM(CASE WHEN kind='income' AND account=? THEN amount WHEN kind IN ('expense','transfer') AND account=? THEN -amount WHEN kind='transfer' AND destination=? THEN amount ELSE 0 END),0) AS total FROM tx`,id,id,id).total;};
  const reserved=id=>one('SELECT COALESCE(SUM(saved),0) AS n FROM goals WHERE account=?',id).n;
  const available=id=>balance(id)-reserved(id);
  const atomic=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  const addTx=(p,linked=null)=>{const kind=choice(p.kind,['income','expense','transfer']), a=account(p.account).id, n=money(p.amount), d=date(p.date||today()); if(d>today())fail('Los movimientos reales no pueden tener fecha futura.'); const dest=kind==='transfer'?account(p.destination).id:null;if(dest===a)fail('Selecciona otra cuenta de destino.'); if(kind!=='income'&&available(a)<n)fail('Saldo libre insuficiente en la cuenta.'); const id=randomUUID();run('INSERT INTO tx VALUES (?,?,?,?,?,?,?,?,?,?)',id,kind,a,dest,n,kind==='transfer'?'Transferencia':str(p.category,'Categoría'),String(p.note??'').slice(0,500),d,linked,new Date().toISOString());return id;};
  function snapshot(){return {accounts:all('SELECT * FROM accounts ORDER BY name').map(a=>({...a,balance:balance(a.id),reserved:reserved(a.id),available:available(a.id)})),tx:all('SELECT * FROM tx ORDER BY date DESC,created DESC'),plans:all('SELECT * FROM plans ORDER BY category'),periodFunds:all('SELECT * FROM period_funds ORDER BY period DESC'),debts:all('SELECT * FROM debts ORDER BY due').map(d=>({...d,paid:one('SELECT COALESCE(SUM(amount),0) AS n FROM tx WHERE linked=?',`debt:${d.id}`).n})),goals:all('SELECT * FROM goals ORDER BY name'),wishes:all('SELECT * FROM wishes ORDER BY name'),recurring:all('SELECT * FROM recurring ORDER BY due'),categories:all('SELECT name FROM categories ORDER BY name').map(x=>x.name)};}
  function mutate(action,p={}){return atomic(()=>{switch(action){
    case 'account.create':run('INSERT INTO accounts VALUES (?,?,?,?)',randomUUID(),str(p.name,'Nombre'),choice(p.kind,['corriente','ahorro','efectivo']),money(p.opening??0,true));break;
    case 'account.rename':account(p.id);run('UPDATE accounts SET name=? WHERE id=?',str(p.name,'Nombre'),p.id);break;
    case 'account.delete':account(p.id);if(balance(p.id)!==0)fail('La cuenta debe tener saldo cero.');run('DELETE FROM accounts WHERE id=?',p.id);break;
    case 'tx.create':addTx(p);break;
    case 'tx.delete':{const t=one('SELECT * FROM tx WHERE id=?',p.id)||fail('Movimiento no encontrado.');if(t.linked)fail('Este movimiento está vinculado a una operación. No puede eliminarse directamente.');run('DELETE FROM tx WHERE id=?',p.id);if(available(t.account)<0||(t.destination&&available(t.destination)<0))fail('Eliminar este movimiento dejaría un saldo disponible negativo.');break;}
    case 'plan.save':{const per=date(p.period);if(periodOf(per)!==per)fail('Selecciona el inicio de una quincena.');const a=account(p.account).id;const cat=str(p.category,'Categoría');run('INSERT INTO plans VALUES (?,?,?,?,?) ON CONFLICT(period,account,category) DO UPDATE SET amount=excluded.amount',randomUUID(),per,a,cat,money(p.amount,true));break;}
    case 'plan.delete':run('DELETE FROM plans WHERE id=?',p.id);break;
    case 'fund.save':{const per=date(p.period);if(periodOf(per)!==per)fail('Selecciona el inicio de una quincena.');const a=account(p.account).id;run('INSERT INTO period_funds VALUES (?,?,?,0) ON CONFLICT(period) DO UPDATE SET account=excluded.account,amount=excluded.amount',per,a,money(p.amount));break;}
    case 'fund.apply':{const fund=one('SELECT * FROM period_funds WHERE period=?',p.period)||fail('No existe un ingreso registrado para esta quincena.');if(fund.applied)fail('El ingreso de esta quincena ya fue aplicado a una cuenta.');const a=account(p.account||fund.account).id;addTx({kind:'income',account:a,amount:fund.amount/100,category:'Salario',note:`Ingreso · Quincena ${fund.period}`,date:p.date||today()},`period-fund:${fund.period}`);run('UPDATE period_funds SET account=?,applied=1 WHERE period=?',a,fund.period);break;}
    case 'debt.create':run('INSERT INTO debts VALUES (?,?,?,?,?)',randomUUID(),str(p.name,'Nombre'),money(p.amount),date(p.due),String(p.note??'').slice(0,500));break;
    case 'debt.pay':{const d=one('SELECT * FROM debts WHERE id=?',p.id)||fail('Deuda no encontrada.');const paid=one('SELECT COALESCE(SUM(amount),0) AS n FROM tx WHERE linked=?',`debt:${d.id}`).n;if(money(p.amount)>d.amount-paid)fail('El abono supera la deuda pendiente.');addTx({...p,kind:'expense',category:'Deudas',note:`Abono · ${d.name}`},`debt:${d.id}`);break;}
    case 'goal.create':run('INSERT INTO goals VALUES (?,?,?,?,?,?)',randomUUID(),str(p.name,'Nombre'),money(p.target),account(p.account).id,0,date(p.due));break;
    case 'goal.contribute':{const g=one('SELECT * FROM goals WHERE id=?',p.id)||fail('Meta no encontrada.');const n=money(p.amount);if(n>available(g.account)||g.saved+n>g.target)fail('El aporte supera el saldo libre o el monto de la meta.');run('UPDATE goals SET saved=saved+? WHERE id=?',n,g.id);break;}
    case 'goal.release':{const g=one('SELECT * FROM goals WHERE id=?',p.id)||fail('Meta no encontrada.');const n=money(p.amount);if(n>g.saved)fail('El monto supera lo reservado.');run('UPDATE goals SET saved=saved-? WHERE id=?',n,g.id);break;}
    case 'wish.create':run('INSERT INTO wishes VALUES (?,?,?,?,?,?)',randomUUID(),str(p.name,'Nombre'),money(p.price),choice(p.priority,['Alta','Media','Baja']),date(p.due),'pending');break;
    case 'wish.buy':{const w=one('SELECT * FROM wishes WHERE id=?',p.id)||fail('Deseo no encontrado.');if(w.status!=='pending')fail('Este deseo ya fue comprado.');addTx({...p,kind:'expense',category:'Otros',note:`Compra · ${w.name}`},`wish:${w.id}`);run("UPDATE wishes SET status='bought' WHERE id=?",w.id);break;}
    case 'wish.delete':{const w=one('SELECT * FROM wishes WHERE id=?',p.id);if(w?.status==='bought')fail('Una compra registrada no puede borrarse aquí.');run('DELETE FROM wishes WHERE id=?',p.id);break;}
    case 'recurring.create':run('INSERT INTO recurring VALUES (?,?,?,?,?,?,?,1)',randomUUID(),str(p.name,'Concepto'),money(p.amount),account(p.account).id,str(p.category,'Categoría'),date(p.due),choice(p.frequency,['semanal','quincenal','mensual']));break;
    case 'recurring.toggle':run('UPDATE recurring SET active=1-active WHERE id=?',p.id);break;
    case 'recurring.pay':{const r=one('SELECT * FROM recurring WHERE id=? AND active=1',p.id)||fail('Pago no encontrado o pausado.');if(p.due!==r.due)fail('El vencimiento ya cambió. Actualiza la pantalla.');addTx({kind:'expense',account:r.account,amount:r.amount/100,category:r.category,note:r.name,date:p.date||today()},`recurring:${r.id}:${r.due}`);run('UPDATE recurring SET due=? WHERE id=?',nextDate(r.due,r.frequency),r.id);break;}
    case 'category.create':run('INSERT INTO categories VALUES (?)',str(p.name,'Categoría',60));break;
    default:fail('Operación desconocida.');}return snapshot();});}
  return {db,snapshot,mutate,close:()=>db.close()};
}
