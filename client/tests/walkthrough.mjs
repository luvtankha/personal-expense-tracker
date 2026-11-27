import { chromium,request } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const origin=process.env.LEDGER_DEMO_URL||'http://127.0.0.1:5334';
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Use a local demo server.');
const output=resolve(process.argv[2]||'../docs/ledger-walkthrough.webm');
const tmp=await mkdtemp(resolve(tmpdir(),'ledger-recording-'));
const requestContext=await request.newContext({baseURL:origin});
const user=await requestContext.post('/api/auth/signup',{data:{name:'Mina Rao',email:'demo-'+randomUUID()+'@example.com',password:'synthetic-ledger-walkthrough'}});
if(!user.ok())throw Error('Signup failed: '+user.status());
const {token}=await user.json();
const auth={Authorization:'Bearer '+token};
const today=new Date(), iso=today.toISOString();
const rows=[
  ['INCOME','Salary','84200.00',0,'Monthly salary'],
  ['EXPENSE','Housing','22100',0,'Apartment rent'],
  ['EXPENSE','Groceries','4825',0,'Monthly groceries'],
  ['EXPENSE','Dining','2450',0,'Dinner with friends'],
  ['EXPENSE','Transport','3800',0,'Transit pass'],
  ['EXPENSE','Utilities','2100',0,'Electricity bill'],
  ['INCOME','Salary','81000',1,'Monthly salary'],
  ['EXPENSE','Housing','22100',1,'Apartment rent'],
  ['EXPENSE','Shopping','15900',1,'Desk upgrade'],
  ['INCOME','Freelance','17900',2,'Design contract'],
  ['EXPENSE','Travel','8750',2,'Train and hotel']
];
for(const [type,category,amount,months,note] of rows){
  const date=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-months,10)).toISOString().slice(0,10);
  const response=await requestContext.post('/api/transactions',{headers:auth,data:{type,category,amount,date,note}});
  if(!response.ok())throw Error('Seed failed: '+response.status());
}
const budget=await requestContext.put('/api/budgets/'+iso.slice(0,7),{headers:auth,data:{amount:'42000'}});
if(!budget.ok())throw Error('Budget seed failed.');
await requestContext.dispose();

const browser=await chromium.launch();
const viewport={width:1220,height:820};
const context=await browser.newContext({viewport,recordVideo:{dir:tmp,size:viewport}});
await context.addInitScript(t=>sessionStorage.setItem('ledger-session',t),token);
const page=await context.newPage();
const video=page.video();
const pause=ms=>new Promise(done=>setTimeout(done,ms));
try{
  await page.goto(origin);
  await page.getByRole('img',{name:/Housing.*Groceries/}).waitFor();
  await pause(1000);
  await page.screenshot({path:resolve('../docs/dashboard.jpg'),type:'jpeg',quality:88});
  await pause(850);
  await page.getByLabel('Filter by category').selectOption('Transport');
  await page.getByRole('img',{name:'Transport: ₹3,800.00'}).first().waitFor();
  await pause(1500);
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  await page.getByRole('button',{name:'Add transaction',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Add transaction'});
  await dialog.getByLabel('Amount (₹)').fill('760');
  await dialog.getByLabel('Notes').pressSequentially('Fresh produce',{delay:75});
  await pause(650);
  await dialog.getByRole('button',{name:'Add transaction',exact:true}).click();
  await page.getByText('Transaction added.',{exact:true}).waitFor();
  await pause(1250);
  await page.getByRole('heading',{name:'Monthly budget',exact:true}).scrollIntoViewIfNeeded();
  await pause(1900);
  await context.close();
  await video.saveAs(output);
}finally{await browser.close();}
console.log('Saved dashboard screenshot and walkthrough.');
