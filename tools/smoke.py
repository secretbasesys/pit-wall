#!/usr/bin/env python3
import sys, json
from playwright.sync_api import sync_playwright

URL = "file:///workspace/work/pit-wall/index.html"
W, H = 390, 844

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/.cache/chrome/chrome-linux64/chrome", args=["--no-sandbox","--disable-gpu"])
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=2)
        errs = []
        pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.goto(URL, wait_until="commit")
        pg.wait_for_timeout(1200)
        pg.screenshot(path="/workspace/work/pit-wall/shots/s_title.png")
        print("errors:", json.dumps(errs, ensure_ascii=False))
        # click new season
        pg.click("[data-act='new']")
        pg.wait_for_timeout(600)
        pg.screenshot(path="/workspace/work/pit-wall/shots/s_season.png")
        pg.click("[data-act='season-go']")
        pg.wait_for_timeout(700)
        pg.screenshot(path="/workspace/work/pit-wall/shots/s_setup.png")
        print("errors2:", json.dumps(errs, ensure_ascii=False))
        b.close()

main()
