"""Actual shipped dist rendered by Chromium, actual loopback Fastify/SQLite. Only HTML/CSS/JS bytes are served from dist; never override API responses."""
import json, os, sys, re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
cfg=json.load(sys.stdin);origin=os.environ['XPH_UI_ORIGIN'];dist=Path(os.environ['XPH_UI_DIST']);dest=Path(os.environ['XPH_UI_SCREEN_DIR']);assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as p:
    args={'headless':True,'args':['--disable-background-networking','--disable-gpu']}
    if os.getenv('XPH_CHROMIUM'):args['executable_path']=os.environ['XPH_CHROMIUM']
    b=p.chromium.launch(**args);contexts={}
    def route(r):
        u=urlsplit(r.request.url)
        if not r.request.url.startswith(origin+'/'):r.abort();return
        if u.path=='/':r.fulfill(path=str(dist/'index.html'),content_type='text/html; charset=utf-8');return
        if re.fullmatch(r'/assets/index-[A-Za-z0-9_-]+\.(js|css)',u.path):r.fulfill(path=str(dist/u.path[1:]),content_type='application/javascript' if u.path.endswith('.js') else 'text/css');return
        r.continue_()
    def screen(role,name):
        if role not in contexts:
            ctx=b.new_context(viewport={'width':1440,'height':960},locale='zh-CN');ctx.route('**/*',route)
            ctx.add_cookies([dict(name=n,value=v,domain='127.0.0.1',path='/',secure=True,httpOnly=n.endswith('_session'),sameSite='Strict') for n,v in [s.strip().split('=',1) for s in cfg['tokens'][role].split(';')]])
            contexts[role]=ctx
        t=contexts[role].new_page();t.goto(origin);t.get_by_label('工作项目').select_option(cfg['pid']);t.get_by_label('工作仓库').select_option(cfg['wid']);t.get_by_role('button',name=name,exact=True).click();return t

    title='配送中心 · 价格审批'
    t=screen('OWNER',title);t.get_by_label('定价商品').select_option(cfg['sku']);t.get_by_label('含税基本单位价（元）').fill('4.00');t.get_by_label('税率（%）').fill('0');t.get_by_label('生效日').fill('2026-01-01');t.get_by_label('本人已核对条款及适用范围').check();t.get_by_role('button',name='提交价格条款').click();expect(t.get_by_role('status')).to_contain_text('待另一位店主审批');expect(t.get_by_text('本人提出，不可自审。')).to_be_visible();t.close()
    t=screen('DUAL',title);t.get_by_label('本人已核对条款及适用范围').check();t.get_by_role('button',name='独立批准此版本').click();expect(t.get_by_role('status')).to_contain_text('已批准价格条款');t.screenshot(path=str(dest/'delivery-01-pricing.png'));t.close();print('PASS true maker cannot self-approve, distinct owner approves price',flush=True)
    def enter(mode):
        t=screen('SALESPERSON',mode);t.get_by_label('订单客户').select_option(cfg['customer']);t.get_by_label('配送日期').fill('2099-01-01');return t
    def item(t):
        t.get_by_label('商品',exact=True).select_option(cfg['sku']);t.get_by_label('正式单位').select_option(cfg['unit']);t.get_by_label('数量',exact=True).fill('2')
    def confirm(t,fn):
        t.get_by_role('button',name='系统重算并预览').click();expect(t.get_by_text('报价核对 · 系统总额 8.00 元')).to_be_visible();t.get_by_label('已核对所有保留行与系统重算金额').check();t.get_by_role('button',name='确认写入销售订单草稿').click();expect(t.get_by_role('status')).to_contain_text('正式销售订单池');t.screenshot(path=str(dest/fn));t.close()
    t=enter('配送中心 · 代客录单');item(t);confirm(t,'delivery-02-proxy.png')
    t=enter('智能工具 · 文字录单');t.get_by_label('粘贴订单原文').fill('[示例] 土豆2kg 单价8.00元 小计16.00元');t.get_by_role('button',name='创建文字任务').click();t.get_by_label('本行操作').select_option('KEEP');t.get_by_label('人工核对依据').fill('[示例] 核对正式商品、单位及原文');item(t);confirm(t,'smart-01-text-review.png');print('PASS proxy + manually reviewed text drafts, no automatic submission',flush=True);b.close()
