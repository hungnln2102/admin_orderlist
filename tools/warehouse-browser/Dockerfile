FROM mcr.microsoft.com/playwright:v1.58.2-noble
USER root
RUN apt-get update && apt-get install -y --no-install-recommends xvfb x11-utils x11vnc novnc openbox curl && curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb && apt-get install -y --no-install-recommends /tmp/chrome.deb && rm -f /tmp/chrome.deb && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.mjs ./
RUN mkdir /profiles && chown -R pwuser:pwuser /profiles /app
USER pwuser
ENV PROFILE_ROOT=/profiles
EXPOSE 6081
CMD ["node","server.mjs"]
