import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const app = 'http://127.0.0.1:5332';
const backend = 'http://127.0.0.1:7712';
export default defineConfig({
  testDir:'tests',testMatch:'**/*.spec.js',timeout:95000,workers:2,
  use:{baseURL:app,screenshot:'only-on-failure',trace:'retain-on-failure'},
  projects:[{name:'chromium',use:{...devices['Desktop Chrome']}},{name:'firefox',use:{...devices['Desktop Firefox']}},{name:'mobile-webkit',use:{...devices['iPhone 15'],defaultBrowserType:'webkit'}}],
  webServer:[
    {command:'java -XX:ActiveProcessorCount=2 -jar target/personal-expense-tracker-1.0.0.jar',cwd:resolve(import.meta.dirname,'../server'),url:backend+'/actuator/health',timeout:90000,
      env:{PORT:'7712',JWT_SECRET:'isolated-playwright-signing-key-portfolio-project',MONGODB_URI:process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27022/ledger_e2e'}},
    {command:'npm run dev -- --strictPort --port 5332',url:app,timeout:90000,env:{APP_BACKEND:backend}}
  ]
});
