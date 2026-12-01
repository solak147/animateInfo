const allowedHosts = new Set(["v.animethemes.moe"]);

function isAllowedVideoUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && allowedHosts.has(url.hostname)
      && !url.username
      && !url.password
      && (!url.port || url.port === "443");
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const source = new URL(request.url).searchParams.get("url");
  if (!source || !isAllowedVideoUrl(source)) {
    return new Response("Unsupported video source", { status: 400 });
  }

  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("Range", range);

  try {
    const upstream = await fetch(source, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const responseHeaders = new Headers();
    for (const name of ["accept-ranges", "content-length", "content-range", "content-type", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set("Cache-Control", "public, max-age=3600");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return new Response("Unable to load preview video", { status: 502 });
  }
}
