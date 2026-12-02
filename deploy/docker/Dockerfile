# ==============================================================================
# ateng-solid-admin-web 极简多阶段构建 Dockerfile（Node 22 + pnpm -> Nginx Unprivileged）
# ==============================================================================
ARG BASE_IMAGE_REGISTRY=docker.io
ARG BASE_NGINX_IMAGE=ghcr.io/atengk/nginx-unprivileged:1.30-alpine
ARG PNPM_REGISTRY=https://registry.npmjs.org
ARG PNPM_VERSION=11.21.0

FROM --platform=$BUILDPLATFORM ${BASE_IMAGE_REGISTRY}/library/node:22-alpine AS builder

ARG PNPM_REGISTRY
ARG PNPM_VERSION

ENV CI="true" \
    PNPM_HOME="/pnpm" \
    PATH="/pnpm:${PATH}"

WORKDIR /workspace

RUN npm --registry="${PNPM_REGISTRY}" install -g "pnpm@${PNPM_VERSION}" \
    && pnpm config set registry "${PNPM_REGISTRY}"

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --registry="${PNPM_REGISTRY}"

COPY . ./
RUN pnpm run build

# 运行阶段：复用 deploy-templates 非特权 Nginx 基础镜像（UID 101、端口 8080）
# hadolint ignore=DL3006
FROM ${BASE_NGINX_IMAGE}

LABEL org.opencontainers.image.title="ateng-solid-admin-web" \
      org.opencontainers.image.description="ateng-solid 管理后台前端工程" \
      org.opencontainers.image.licenses="Apache-2.0"

ENV API_UPSTREAM=http://127.0.0.1:28100 \
    NGINX_ENVSUBST_FILTER=^API_UPSTREAM$

USER root

COPY deploy/docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder --chown=101:101 /workspace/dist /usr/share/nginx/html

USER 101

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
