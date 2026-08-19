# 部署说明

写给未来的自己看的。目标环境是**阿里云 ECS + Nginx**，顺带说明 GitHub Pages
的差异。整站是纯静态产物，没有后端、没有数据库、没有环境依赖——部署这件事
本质上就是"把一个文件夹传上去"。

---

## 一、构建

```bash
npm install
npm run build
```

产物在 **`dist/`**，结构大致是：

```
dist/
├── index.html                      入口，所有 meta 标签在这里
├── og-cover.jpg                    分享预览图（public/ 下的文件原样复制过来）
├── favicon.svg
└── assets/
    ├── index-xxxxxxxx.js           主包（含 Konva，约 560KB / gzip 约 175KB）
    ├── index-xxxxxxxx.css
    ├── ImageCropModal-xxxxxxxx.js  裁切面板（懒加载，用户点开才下载）
    └── UnsplashPanel-xxxxxxxx.js   在线图库（懒加载）
```

文件名里的哈希是内容指纹，内容一变文件名就变——所以 `assets/` 下的文件可以
放心设置长期强缓存，而 `index.html` **必须不缓存**（它是唯一记录"当前该加载
哪个哈希"的地方，缓存住了就永远加载旧版本）。下面 Nginx 配置里体现了这一点。

### 本地先验一遍生产构建

```bash
npm run preview
```

这条命令起的是 **`dist/` 的静态服务**，不是开发服务器。开发模式能跑不代表
生产能跑（模块解析方式、环境变量注入、代码分割都不一样），发布前务必用它
过一遍。默认地址 <http://localhost:4173>。

---

## 二、部署路径（根目录 vs 子路径）

| 部署位置 | 命令 |
|---|---|
| 域名根目录（ECS + Nginx，`https://你的域名/`） | `npm run build` |
| GitHub Pages 项目页（`https://用户名.github.io/仓库名/`） | 见下 |

GitHub Pages 的项目页在一个**子路径**下，必须告诉 Vite 这件事，否则页面能
打开但所有 JS/CSS 都 404——产物里的资源引用会是 `/assets/xxx.js`，指到了
用户主页根目录而不是仓库子目录。

```bash
BASE_PATH=/仓库名/ npm run build
```

PowerShell：

```bash
$env:BASE_PATH='/仓库名/'; npm run build
```

结尾的斜杠会被 `vite.config.ts` 自动补齐，忘了也没关系。用户主页仓库
（`用户名.github.io`）本身就在根目录，不需要设这个变量。

---

## 三、上传到阿里云 ECS

假设 Nginx 的站点根目录是 `/var/www/portfolio`。

```bash
rsync -avz --delete dist/ root@你的服务器IP:/var/www/portfolio/
```

`--delete` 会清掉服务器上已经不在 `dist/` 里的旧文件。这一条是有意加的：
带哈希的资源文件每次构建都换名字，不删的话旧文件会无限堆积。

没有 rsync（比如 Windows 上）就用 scp：

```bash
scp -r dist/* root@你的服务器IP:/var/www/portfolio/
```

scp 不会删旧文件，隔一段时间手动清一次 `assets/` 目录。

---

## 四、Nginx 配置

```nginx
server {
    listen 80;
    server_name 你的域名;
    root /var/www/portfolio;
    index index.html;

    # 编辑入口：齿轮链接到 /edit，必须在服务器层校验后才返回 SPA。
    # 密码哈希文件不进仓库，创建方式见下面“编辑入口保护”。
    location = /edit {
        auth_basic "Portfolio editor";
        auth_basic_user_file /etc/nginx/.htpasswd-portfolio-editor;
        try_files $uri $uri/ /index.html;
    }

    # 同时保护尾随斜杠和未来可能放在 /edit/ 下的编辑资源。
    location ^~ /edit/ {
        auth_basic "Portfolio editor";
        auth_basic_user_file /etc/nginx/.htpasswd-portfolio-editor;
        try_files $uri $uri/ /index.html;
    }

    # SPA 的 history 路由回退。项目详情页 /projects/:slug 和编辑入口 /edit
    # 刷新时都需要它，否则会 404。
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 带内容哈希的资源可以长期强缓存：内容一变文件名就变，不存在缓存过期问题
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # index.html 绝对不能缓存——它是唯一记录"现在该加载哪个哈希"的文件，
    # 缓存住了用户就会永远停在旧版本上，而且很难自己发现
    location = /index.html {
        add_header Cache-Control "no-cache, must-revalidate";
    }

    gzip on;
    gzip_types text/css application/javascript image/svg+xml;
    gzip_min_length 1024;
}
```

改完配置：

```bash
nginx -t && systemctl reload nginx
```

`nginx -t` 先验语法。直接 reload 一个语法错误的配置会让整个 Nginx 起不来，
连带其它站点一起挂掉。

### 编辑入口保护

访客页面右上角的齿轮会打开 `/edit`。这个路径由上面的 Nginx `auth_basic`
保护；前端不保存密码，也不再支持 `?edit=1` 这种可绕过的公开开关。

先在服务器上创建密码文件（命令会交互式要求输入用户名和密码，**不要**把
密码写进命令历史、仓库或 `.env`）：

```bash
apt-get update && apt-get install -y apache2-utils
htpasswd -c /etc/nginx/.htpasswd-portfolio-editor portfolio-editor
chmod 640 /etc/nginx/.htpasswd-portfolio-editor
nginx -t && systemctl reload nginx
```

编辑完成后，点击网页右上角“保存并退出”：当前改动会先保存到**这台设备**
的本机预览草稿并回到访客首页，方便立即检查效果。弹层中的“同时下载三份
配置文件”默认不勾选；只有勾选后才下载 `profile.json`、`content.json`、
`layout.json`。将下载的文件替换到仓库 `config/` 下、重新构建并部署，改动
才会对所有访客生效。

### HTTPS

用 certbot 申请免费证书（微信里打开 http 链接会提示不安全，实际影响转发
意愿）：

```bash
certbot --nginx -d 你的域名
```

---

## 五、部署后必须做的两件事

### 1. 把 og:image / og:url 的域名换成真实域名

✅ **本仓库已经填成 `https://zhaobaiwen.com`（第十一轮），不需要再改。**
下面这段留给 fork 本项目的人——`index.html` 里这三处必须换成**你自己的**域名：

- `<meta property="og:image" content="...">`
- `<meta property="og:url" content="...">`
- `<meta name="twitter:image" content="...">`

**Open Graph 的 image 和 url 必须是绝对 URL**，写相对路径在微信里等于没写
（分享出去没有配图）。改完重新构建部署。

改好之后可以用微信开发者工具或者直接发给自己一条链接验证——微信对预览图
有缓存，改了之后可能要等一会儿或者换个带随机查询参数的链接才能看到新图。

### 2. 确认 Unsplash 功能的取舍

`VITE_UNSPLASH_ACCESS_KEY` 是构建时注入的：

- **不配置**（推荐给"只是把作品集发出去"的场景）：在线图库 tab 会显示一段
  提示，其它功能完全不受影响。
- **配置了**：key 会被打进前端产物，任何访问者都能看到。Unsplash 的 Access
  Key 本来就是设计成公开的客户端标识（只读公开图片、按应用限流），这样用
  是符合它设计的，但心里要有数。**绝对不要**把 Secret Key 放进任何 `VITE_`
  变量。

---

## 六、发布前自查

- [ ] `npm run build` 通过，没有类型错误
- [ ] `npm run preview` 起来之后功能正常（不只是首页能打开）
- [ ] `index.html` 里的 og:image / og:url 已经换成真实域名
- [ ] 用手机真机打开一次（这个站最主要的访问场景就是手机）
- [ ] 访问 `/` 确认访客视图——编辑工具栏不该出现，右上角齿轮可见
- [ ] 点击齿轮访问 `/edit`——Nginx 应要求登录；登录后才显示编辑工具
- [ ] 深浅两种主题各看一眼

更完整的人工验证清单见 [MANUAL_TEST_CHECKLIST.md](MANUAL_TEST_CHECKLIST.md)。
