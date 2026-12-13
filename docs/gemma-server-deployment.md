# 常驻 Gemma 服务部署

GitHub Actions 中的 Ollama/Gemma 仅用于临时验收。常驻服务应运行在用户控制的 Linux 主机或云服务器上。

## 运行要求

- 已安装 Docker Engine 和 Docker Compose 插件。
- 主机有足够内存和磁盘空间；模型首次下载需要网络。
- CPU 可以启动小模型，但响应速度取决于主机性能。GPU 不是本配置的必要条件。
- 生产环境应使用 HTTPS 反向代理、访问控制和防火墙；不要把 Ollama 的 11434 端口公开到互联网。

## 启动

在服务器克隆仓库后执行：

```sh
docker compose -f docker-compose.production.yml up -d --build
```

Compose 会启动 Ollama、下载 `gemma3:1b`，然后启动网页服务。网页服务监听主机的 4173 端口；Ollama 只在 Docker 内部网络可见。模型数据保存在 `ollama_data` 卷中，容器重建后仍保留。

可检查状态：

```sh
docker compose -f docker-compose.production.yml ps
docker compose -f docker-compose.production.yml logs -f web ollama gemma-init
```

## 配置与安全

默认模型为 `gemma3:1b`。网页后端通过内部地址 `GEMMA_URL=http://ollama:11434` 调用模型；模型调用地址不暴露在浏览器脚本中。

如果模型不可用或超时，后端会返回模拟回答并显示提示。当前服务没有用户登录、速率限制或多租户隔离，不应在没有 HTTPS、访问控制和请求限流的情况下公开给互联网。

## 目前限制

此文件提供可复现的常驻部署模板，不代表已经替用户购买、开通或启动云服务器。真正上线还需要选择主机提供商、创建服务器、配置域名/HTTPS/防火墙，并在该服务器上运行 Compose。Gemma 仅负责文字说明，不替代 KataGo 的落子、胜率计算或逐手复盘。
