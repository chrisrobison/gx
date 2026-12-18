"""Browser smoke tests (Playwright + headless Chrome with SwiftShader).
Usage: python3 tests/browser/run.py steps.json [--url http://127.0.0.1:8765/#trillion-grains] [--mobile]
steps: [["js", code] | ["shot", file] | ["wait", ms] | ["click", selector] | ["key", code]]
The page runs with window.GX_TEST = true, so nothing animates until a step calls ENGINE.step/render."""
import sys, json, asyncio
from playwright.async_api import async_playwright

async def main(steps, url, mobile, out):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 780} if mobile else {'width': 1280, 'height': 760}, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
        await ctx.add_init_script('window.GX_TEST = true;')
        pg = await ctx.new_page()
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await pg.goto(url)
        await pg.wait_for_function('window.ENGINE || document.getElementById("gx-err") && !document.getElementById("gx-err").hidden', timeout=60000)
        for kind, arg in steps:
            if kind == 'js':
                r = await pg.evaluate(arg)
                if r is not None: print('JS>', json.dumps(r)[:2500])
            elif kind == 'shot': await pg.screenshot(path=out + arg); print('shot', arg)
            elif kind == 'wait': await pg.wait_for_timeout(arg)
            elif kind == 'click': await pg.click(arg)
            elif kind == 'key': await pg.keyboard.press(arg)
        print('\n'.join(logs[:40]) or 'no console errors')
        await b.close()

if __name__ == '__main__':
    a = sys.argv
    url = a[a.index('--url') + 1] if '--url' in a else 'http://127.0.0.1:8765/#trillion-grains'
    asyncio.run(main(json.load(open(a[1])), url, '--mobile' in a, '/home/claude/shots/'))
