import { randomUUID } from 'node:crypto';
import { expect,test } from '@playwright/test';

test('auth, ledger updates, budget, filtered charts, export and retained history',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Create an account'}).click();
  await page.getByLabel('Name',{exact:true}).fill('Alex Ledger');
  await page.getByLabel('Email address').fill(randomUUID()+'@example.com');
  await page.getByLabel('Password').fill('portfolio-private-session-test');
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Hello, Alex'})).toBeVisible();
  for(const [type,category,amount,note] of [['INCOME','Salary','5000.50','Payday'],['EXPENSE','Groceries','255.25','Weekly market']]){
    await page.getByRole('button',{name:'Add transaction',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Add transaction'});
    await dialog.getByRole('combobox',{name:'Type',exact:true}).selectOption(type);
    await dialog.getByRole('combobox',{name:'Category',exact:true}).selectOption(category);
    await dialog.getByLabel('Amount (₹)').fill(amount);
    await dialog.getByLabel('Notes').fill(note);
    await dialog.getByRole('button',{name:'Add transaction',exact:true}).click();
    await expect(page.getByText(note,{exact:true})).toBeVisible();
  }
  await expect(page.locator('.stat.balance')).toContainText('4,745.25');
  await expect(page.getByRole('img',{name:/Groceries/})).toBeVisible();
  await page.getByRole('button',{name:'Set budget',exact:true}).click();
  await page.getByLabel('Monthly limit (₹)').fill('1000');
  await page.getByRole('button',{name:'Save budget',exact:true}).click();
  await expect(page.getByText('26% of the monthly limit',{exact:true})).toBeVisible();
  await page.getByLabel('Filter by type').selectOption('EXPENSE');
  await expect(page.getByText('Payday',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Weekly market',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Edit Weekly market'}).click();
  await page.getByLabel('Notes').fill('Market receipt');
  await page.getByRole('button',{name:'Save transaction'}).click();
  await expect(page.getByText('Market receipt',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText('Market receipt',{exact:true})).toBeVisible();
  const downloaded=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export CSV'}).click();
  expect((await downloaded).suggestedFilename()).toBe('ledger-transactions.csv');
  await page.getByRole('button',{name:'Toggle theme'}).click();
  await expect(page.locator('.ledger-shell')).toHaveClass(/dark/);
  await page.getByRole('button',{name:'Delete Market receipt'}).click();
  await page.getByRole('button',{name:'Delete transaction',exact:true}).click();
  await expect(page.getByText('Market receipt',{exact:true})).toHaveCount(0);
  expect(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth)).toBe(true);
});
