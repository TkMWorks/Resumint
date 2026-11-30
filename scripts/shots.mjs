// Screenshots of the production build in each view. Usage: node scripts/shots.mjs [resume.json]
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const file = process.argv[2] ?? 'samples/example.json';
const PORT = 4175;
mkdirSync('out/shots', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
for (let i = 0; i < 80; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });
  const settle = (ms = 1500) => new Promise((r) => setTimeout(r, ms));
  const input = await page.$('#file');
  await page.screenshot({ path: 'out/shots/1-start.png' });

  await input.uploadFile(file);
  await page.waitForFunction(() => /Done/.test(document.querySelector('#status')?.textContent ?? ''), { timeout: 30000 });
  await page.select('#theme', 'compact');
  await settle(3000);
  await page.screenshot({ path: 'out/shots/2-preview-compact.png' });

  await page.click('#tab-compare');
  await page.waitForFunction(() => document.querySelectorAll('#compare-grid iframe').length === 2, { timeout: 30000 });
  await settle(3000);
  await page.screenshot({ path: 'out/shots/3-compare.png' });

  await page.click('#tab-guide');
  await page.waitForSelector('#guide table');
  await settle(500);
  await page.screenshot({ path: 'out/shots/4-guide.png' });
  await page.evaluate(() => document.querySelector('#pane-guide').scrollTo(0, 560));
  await settle(300);
  await page.screenshot({ path: 'out/shots/5-guide-fields.png' });
} finally { await browser.close(); try { process.kill(-server.pid); } catch {} }
console.log('screenshots in out/shots');
