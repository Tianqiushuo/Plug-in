from __future__ import annotations

import base64
from dataclasses import dataclass
import hashlib
import json
import random
import re
import time
import uuid

import httpx
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import padding


@dataclass
class VerifyResult:
    valid: bool
    checker: str
    message: str


def _extract_jsonp_dict(text: str) -> dict:
    s = text.strip()
    m = re.search(r"^[^(]+\((.*)\)\s*;?\s*$", s, re.S)
    payload = m.group(1) if m else s
    payload = payload.strip()
    if not payload:
        return {}
    try:
        data = json.loads(payload)
        return data if isinstance(data, dict) else {}
    except Exception:  # noqa: BLE001
        pass
    try:
        # 部分返回是单引号 JSONP，做最小兼容转换
        data = json.loads(payload.replace("'", '"'))
        return data if isinstance(data, dict) else {}
    except Exception:  # noqa: BLE001
        return {}


def _has_risk_or_captcha(text: str) -> bool:
    return any(k in text for k in ("验证码", "captcha", "风控", "risk", "滑块"))


def _verify_wangyihao(login_id: str, password: str) -> VerifyResult:
    try:
        from playwright.sync_api import Error as PlaywrightError
        from playwright.sync_api import sync_playwright
    except Exception:  # noqa: BLE001
        return VerifyResult(
            valid=False,
            checker="wangyihao_browser",
            message="网易号校验依赖 Playwright。请在 mod_pl-api 环境安装 playwright 并执行 playwright install chromium。",
        )

    user_selectors = [
        "input[name='username']",
        "input[name='email']",
        "input[name='phone']",
        "input[name='account']",
        "input[name='un']",
        "input[autocomplete='username']",
        "input[type='text']",
    ]
    password_selectors = [
        "input[name='password']",
        "input[autocomplete='current-password']",
        "input[type='password']",
    ]
    login_btn_selectors = [
        "button:has-text('登录')",
        "button:has-text('立即登录')",
        "input[type='submit']",
        ".u-loginbtn",
        ".j-login",
        ".loginbtn",
    ]
    error_selectors = [
        ".u-login-err-msg",
        ".err-msg",
        ".error-msg",
        ".ferrorhead",
        ".j-error",
        ".login-error",
    ]

    def _all_targets(page):
        return [page, *page.frames]

    def _click_first(targets, selectors) -> bool:
        for t in targets:
            for sel in selectors:
                try:
                    loc = t.locator(sel).first
                    if loc.count() == 0:
                        continue
                    loc.click(timeout=1200)
                    return True
                except Exception:  # noqa: BLE001
                    continue
        return False

    def _fill_first(targets, selectors, value: str) -> bool:
        for t in targets:
            for sel in selectors:
                try:
                    loc = t.locator(sel).first
                    if loc.count() == 0:
                        continue
                    loc.fill(value, timeout=1500)
                    return True
                except Exception:  # noqa: BLE001
                    continue
        return False

    def _read_error(targets) -> str:
        for t in targets:
            for sel in error_selectors:
                try:
                    loc = t.locator(sel).first
                    if loc.count() == 0:
                        continue
                    txt = (loc.inner_text(timeout=800) or "").strip()
                    if txt:
                        return txt
                except Exception:  # noqa: BLE001
                    continue
            try:
                txt = (t.locator("text=/验证码|风控|登录失败|错误|失败/").first.inner_text(timeout=500) or "").strip()
                if txt and any(k in txt for k in ("验证码", "风控", "失败", "错误")):
                    return txt
            except Exception:  # noqa: BLE001
                pass
        return ""

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(locale="zh-CN")
            page = context.new_page()
            page.goto("https://mp.163.com/", wait_until="domcontentloaded", timeout=25000)
            # 若首页未出现登录控件，尝试直接打开通行证登录页
            if "login" not in page.url and "passport" not in page.url:
                try:
                    page.goto("https://reg.163.com/logins.jsp", wait_until="domcontentloaded", timeout=25000)
                except Exception:  # noqa: BLE001
                    pass

            # 先拉起登录弹层，再切到账号/密码登录
            targets = _all_targets(page)
            _click_first(
                targets,
                [
                    "a:has-text('登录')",
                    "button:has-text('登录')",
                    "text=立即登录",
                    "text=登录",
                ],
            )
            _click_first(targets, ["text=账号登录", "text=密码登录", ".u-login-entry", ".j-account-login"])

            # 页面可能懒加载或在 iframe 中，循环尝试定位输入框
            filled_user = False
            filled_pwd = False
            for _ in range(16):
                targets = _all_targets(page)
                if not filled_user:
                    filled_user = _fill_first(targets, user_selectors, login_id)
                if not filled_pwd:
                    filled_pwd = _fill_first(targets, password_selectors, password)
                if filled_user and filled_pwd:
                    break
                _click_first(targets, ["text=账号登录", "text=密码登录", ".u-login-entry", ".j-account-login"])
                time.sleep(0.4)
            if not (filled_user and filled_pwd):
                browser.close()
                return VerifyResult(
                    valid=False,
                    checker="wangyihao_browser",
                    message="网易号校验失败：未定位到登录输入框（页面结构可能已变更）",
                )

            if not _click_first(targets, login_btn_selectors):
                browser.close()
                return VerifyResult(
                    valid=False,
                    checker="wangyihao_browser",
                    message="网易号校验失败：未定位到登录按钮（页面结构可能已变更）",
                )

            # 等待页面响应
            deadline = time.time() + 12
            while time.time() < deadline:
                time.sleep(0.5)
                targets = _all_targets(page)
                err = _read_error(targets)
                if err:
                    browser.close()
                    if _has_risk_or_captcha(err):
                        return VerifyResult(valid=False, checker="wangyihao_browser", message=f"网易号校验需要验证码/风控：{err}")
                    return VerifyResult(valid=False, checker="wangyihao_browser", message=f"网易号校验未通过：{err}")
                current_url = page.url
                if "mp.163.com" in current_url and ("login" not in current_url and "reg.163.com" not in current_url):
                    cookies = context.cookies()
                    if any("163.com" in (c.get("domain") or "") for c in cookies):
                        browser.close()
                        return VerifyResult(valid=True, checker="wangyihao_browser", message="网易号账号密码校验通过")

            browser.close()
            return VerifyResult(
                valid=False,
                checker="wangyihao_browser",
                message="网易号校验未得到明确结果（可能需要验证码/二次验证），请人工登录确认。",
            )
    except PlaywrightError as e:
        msg = str(e)
        if "Executable doesn't exist" in msg or "Please run" in msg:
            return VerifyResult(
                valid=False,
                checker="wangyihao_browser",
                message="网易号校验依赖 Chromium 浏览器。请执行 playwright install chromium 后重试。",
            )
        return VerifyResult(valid=False, checker="wangyihao_browser", message=f"网易号浏览器校验失败：{msg}")
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="wangyihao_browser", message=f"网易号校验请求失败：{e}")


def _verify_sohu(login_id: str, password: str) -> VerifyResult:
    url = "https://v4.passport.sohu.com/i/login/116005"
    pwd_md5 = hashlib.md5(password.encode("utf-8")).hexdigest()
    payload = {
        "userid": login_id,
        "password": pwd_md5,
        "appid": "116005",
        "persistentCookie": "1",
    }
    headers = {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Origin": "https://passport.sohu.com",
        "Referer": "https://passport.sohu.com/",
        "User-Agent": "Mozilla/5.0",
        "X-Requested-With": "XMLHttpRequest",
    }
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            resp = client.post(url, data=payload, headers=headers)
            data = _extract_jsonp_dict(resp.text)
            if "ppinf" in client.cookies:
                return VerifyResult(valid=True, checker="sohu_http", message="搜狐号账号密码校验通过")
    except httpx.TimeoutException:
        return VerifyResult(valid=False, checker="sohu_http", message="搜狐号登录接口超时，请稍后重试")
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="sohu_http", message=f"搜狐号校验请求失败：{e}")

    raw_msg = str(
        data.get("message")
        or data.get("msg")
        or data.get("statusText")
        or data.get("desc")
        or ""
    )
    status = data.get("status")
    code = data.get("code")
    if status in (0, 200) or code in (0, 200):
        return VerifyResult(valid=True, checker="sohu_http", message="搜狐号账号密码校验通过")
    if _has_risk_or_captcha(raw_msg):
        return VerifyResult(valid=False, checker="sohu_http", message=f"搜狐号校验需要验证码/风控：{raw_msg or '请人工登录一次'}")
    return VerifyResult(valid=False, checker="sohu_http", message=f"搜狐号校验未通过：{raw_msg or '账号或密码错误'}")


def _verify_baijiahao(login_id: str, password: str) -> VerifyResult:
    # 百家号基于百度 Passport 登录链路（token + RSA 公钥 + login）
    tpl = "mn"
    gid = str(uuid.uuid4()).upper()
    base_headers = {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "Referer": "https://passport.baidu.com/",
    }
    cb = f"bd__cbs__{random.randint(100000, 999999)}"
    now_ms = int(time.time() * 1000)
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            token_resp = client.get(
                "https://passport.baidu.com/v2/api/",
                params={
                    "getapi": "",
                    "tpl": tpl,
                    "apiver": "v3",
                    "tt": now_ms,
                    "class": "login",
                    "gid": gid,
                    "logintype": "basicLogin",
                    "callback": cb,
                },
                headers=base_headers,
            )
            token_data = _extract_jsonp_dict(token_resp.text)
            token = str(((token_data.get("data") or {}) if isinstance(token_data.get("data"), dict) else {}).get("token") or "")
            if not token:
                return VerifyResult(
                    valid=False,
                    checker="baijiahao_http",
                    message="百家号校验失败：未获取到百度登录 token（可能被风控拦截）",
                )

            key_resp = client.get(
                "https://passport.baidu.com/v2/getpublickey",
                params={
                    "token": token,
                    "tpl": tpl,
                    "apiver": "v3",
                    "tt": int(time.time() * 1000),
                    "gid": gid,
                    "callback": cb,
                },
                headers=base_headers,
            )
            key_data = _extract_jsonp_dict(key_resp.text)
            pubkey = str(key_data.get("pubkey") or "")
            rsakey = str(key_data.get("key") or "")
            if not pubkey or not rsakey:
                return VerifyResult(
                    valid=False,
                    checker="baijiahao_http",
                    message="百家号校验失败：未获取到百度登录公钥（可能被风控拦截）",
                )

            public_key = serialization.load_pem_public_key(pubkey.encode("utf-8"))
            encrypted = public_key.encrypt(password.encode("utf-8"), padding.PKCS1v15())
            encrypted_password = base64.b64encode(encrypted).decode("ascii")

            login_cb = f"parent.bd__pcbs__{random.randint(100000, 999999)}"
            login_resp = client.post(
                "https://passport.baidu.com/v2/api/",
                params={"login": ""},
                data={
                    "staticpage": "https://www.baidu.com/cache/user/html/v3Jump.html",
                    "charset": "UTF-8",
                    "token": token,
                    "tpl": tpl,
                    "apiver": "v3",
                    "tt": int(time.time() * 1000),
                    "codestring": "",
                    "safeflg": "0",
                    "u": "https://baijiahao.baidu.com/",
                    "isPhone": "false",
                    "detect": "1",
                    "gid": gid,
                    "quick_user": "0",
                    "logintype": "basicLogin",
                    "logLoginType": "pc_loginBasic",
                    "idc": "",
                    "loginmerge": "true",
                    "username": login_id,
                    "password": encrypted_password,
                    "verifycode": "",
                    "mem_pass": "on",
                    "rsakey": rsakey,
                    "crypttype": "12",
                    "ppui_logintime": "22222",
                    "countrycode": "",
                    "callback": login_cb,
                },
                headers={
                    **base_headers,
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Origin": "https://passport.baidu.com",
                },
            )
    except httpx.TimeoutException:
        return VerifyResult(valid=False, checker="baijiahao_http", message="百家号登录接口超时，请稍后重试")
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="baijiahao_http", message=f"百家号校验请求失败：{e}")

    login_text = login_resp.text
    login_data = _extract_jsonp_dict(login_text)
    errno = str(login_data.get("errno") or login_data.get("errNo") or "")
    if errno == "0" or ("BDUSS" in login_text and "err_no=0" in login_text):
        return VerifyResult(valid=True, checker="baijiahao_http", message="百家号账号密码校验通过")

    msg = str(login_data.get("msg") or login_data.get("errInfo") or login_data.get("message") or "")
    if not msg:
        m = re.search(r"msg['\"]?\s*[:=]\s*['\"]([^'\"]+)['\"]", login_text)
        msg = m.group(1) if m else ""
    if _has_risk_or_captcha(msg + login_text):
        return VerifyResult(valid=False, checker="baijiahao_http", message=f"百家号校验需要验证码/风控：{msg or '请人工登录一次'}")
    return VerifyResult(valid=False, checker="baijiahao_http", message=f"百家号校验未通过：{msg or '账号或密码错误'}")


def _verify_toutiao(login_id: str, password: str) -> VerifyResult:
    login_page = "https://mp.toutiao.com/auth/login/"
    post_url = "https://mp.toutiao.com/auth/login_post/"
    headers = {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json, text/plain, */*",
        "Referer": login_page,
    }
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            page = client.get(login_page, headers=headers)
            if page.status_code >= 500:
                return VerifyResult(valid=False, checker="toutiao_http", message="今日头条登录页不可用，请稍后重试")
            csrf = client.cookies.get("csrftoken", "")
            if not csrf:
                m = re.search(r"name=['\"]csrfmiddlewaretoken['\"]\s+value=['\"]([^'\"]+)['\"]", page.text)
                csrf = m.group(1) if m else ""
            if not csrf:
                return VerifyResult(
                    valid=False,
                    checker="toutiao_http",
                    message="今日头条校验失败：未获取到 CSRF token（可能被风控或页面策略拦截）",
                )
            resp = client.post(
                post_url,
                data={"name_or_email": login_id, "password": password},
                headers={
                    **headers,
                    "Origin": "https://mp.toutiao.com",
                    "X-CSRFToken": csrf,
                    "X-Requested-With": "XMLHttpRequest",
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                },
            )
            data = resp.json() if resp.content else {}
    except httpx.TimeoutException:
        return VerifyResult(valid=False, checker="toutiao_http", message="今日头条登录接口超时，请稍后重试")
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="toutiao_http", message=f"今日头条校验请求失败：{e}")

    msg = str(data.get("message") or data.get("msg") or data.get("detail") or "")
    status = data.get("status")
    if status in (0, "0", "success") or msg.lower() in {"success", "ok"}:
        return VerifyResult(valid=True, checker="toutiao_http", message="今日头条账号密码校验通过")
    if _has_risk_or_captcha(msg):
        return VerifyResult(valid=False, checker="toutiao_http", message=f"今日头条校验需要验证码/风控：{msg or '请人工登录一次'}")
    return VerifyResult(valid=False, checker="toutiao_http", message=f"今日头条校验未通过：{msg or '账号或密码错误'}")


def _verify_csdn(login_id: str, password: str) -> VerifyResult:
    url = "https://passport.csdn.net/v1/register/pc/login/doLogin"
    payload = {
        "loginType": 1,
        "pwdOrVerifyCode": password,
        "userIdentification": login_id,
        "uaToken": "",
        "webUmidToken": "",
    }
    headers = {
        "Content-Type": "application/json;charset=UTF-8",
        "Origin": "https://passport.csdn.net",
        "Referer": "https://passport.csdn.net/login",
        "User-Agent": "Mozilla/5.0",
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json, text/plain, */*",
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, json=payload, headers=headers)
        data = resp.json() if resp.content else {}
    except httpx.TimeoutException:
        return VerifyResult(valid=False, checker="csdn_http", message="CSDN 登录接口超时，请稍后重试")
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="csdn_http", message=f"CSDN 校验请求失败：{e}")

    code = data.get("code")
    if code == 0:
        return VerifyResult(valid=True, checker="csdn_http", message="CSDN 账号密码校验通过")

    msg = str(data.get("msg") or data.get("message") or "账号或密码错误")
    return VerifyResult(valid=False, checker="csdn_http", message=f"CSDN 校验未通过：{msg}")


def _verify_segmentfault(login_id: str, password: str) -> VerifyResult:
    login_page = "https://segmentfault.com/user/login"
    try:
        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
            page = client.get(login_page)
            if page.status_code >= 500:
                return VerifyResult(
                    valid=False, checker="segmentfault_http", message="SegmentFault 登录页不可用，请稍后重试"
                )
            sid = client.cookies.get("PHPSESSID", "")
            if not sid:
                return VerifyResult(
                    valid=False, checker="segmentfault_http", message="SegmentFault 会话初始化失败，无法执行校验"
                )
            url = f"https://segmentfault.com/api/user/login?_={sid}"
            resp = client.post(
                url,
                data={"mail": login_id, "password": password},
                headers={
                    "Referer": login_page,
                    "X-Requested-With": "XMLHttpRequest",
                    "User-Agent": "Mozilla/5.0",
                    "Accept": "application/json, text/plain, */*",
                },
            )
            data = resp.json() if resp.content else {}
    except httpx.TimeoutException:
        return VerifyResult(
            valid=False, checker="segmentfault_http", message="SegmentFault 登录接口超时，请稍后重试"
        )
    except Exception as e:  # noqa: BLE001
        return VerifyResult(valid=False, checker="segmentfault_http", message=f"SegmentFault 校验请求失败：{e}")

    status = data.get("status")
    if status == 0:
        return VerifyResult(valid=True, checker="segmentfault_http", message="SegmentFault 账号密码校验通过")
    msg = str(data.get("message") or data.get("msg") or "账号或密码错误")
    return VerifyResult(valid=False, checker="segmentfault_http", message=f"SegmentFault 校验未通过：{msg}")


def verify_platform_login(platform_code: str, login_id: str, password: str) -> VerifyResult:
    code = platform_code.strip().lower()
    if code == "wangyihao":
        return _verify_wangyihao(login_id, password)
    if code == "sohu":
        return _verify_sohu(login_id, password)
    if code == "baijiahao":
        return _verify_baijiahao(login_id, password)
    if code == "toutiao":
        return _verify_toutiao(login_id, password)
    if code == "csdn":
        return _verify_csdn(login_id, password)
    if code == "segmentfault":
        return _verify_segmentfault(login_id, password)
    if code == "huangye88":
        # 88 黄页网为站长类系统，登录接口随版本变化且无稳定公开 API；此处仅做空值校验。
        if not login_id.strip() or not password.strip():
            return VerifyResult(valid=False, checker="huangye88", message="账号或密码不能为空")
        return VerifyResult(
            valid=True,
            checker="huangye88_skipped",
            message="黄页88 未对接远程密码校验：请确认账号可在官网登录后再绑定；实际登录态以浏览器扩展检测为准。",
        )
    return VerifyResult(
        valid=False,
        checker="unsupported",
        message=(
            f"平台 {platform_code} 暂未接入无插件真实校验（远程：csdn、segmentfault、sohu、baijiahao、toutiao；"
            "wangyihao 为浏览器自动化；huangye88 仅校验非空）"
        ),
    )
