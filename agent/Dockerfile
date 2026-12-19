FROM node:22-alpine

# Optional lightweight runtimes & archive tools for deployed Node/Python MCP servers
RUN apk add --no-cache bash curl python3 py3-pip tar unzip ca-certificates

ENV MCP_RELAY_HOST=0.0.0.0 \
    MCP_RELAY_PORT=8443 \
    MCP_RELAY_ROOT=/opt/mcp-relay \
    MCP_RELAY_CORS_ORIGIN=* \
    NODE_ENV=production

WORKDIR /opt/mcp-relay/agent

COPY package.json stdio-bridge.mjs server.mjs ./

RUN mkdir -p /opt/mcp-relay/instances

VOLUME ["/opt/mcp-relay"]

EXPOSE 8443

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "const fs=require('node:fs');const p=process.env.MCP_RELAY_PORT||8443;let t=process.env.MCP_RELAY_TOKEN||'';if(!t){try{t=JSON.parse(fs.readFileSync((process.env.MCP_RELAY_ROOT||'/opt/mcp-relay')+'/agent-config.json','utf8')).token||'';}catch{}}fetch('http://127.0.0.1:'+p+'/api/health',{headers:{Authorization:'Bearer '+t}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1));"

CMD ["node", "server.mjs"]
