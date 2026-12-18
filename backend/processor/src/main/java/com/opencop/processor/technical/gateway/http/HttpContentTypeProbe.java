// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.http;

import com.opencop.processor.ports.gateway.ContentTypeProbe;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.Optional;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Probes a stream URL with a GET and returns the response's {@code Content-Type}, then drops the
 * connection — live feeds never end, so the body is never read.
 *
 * <p>Certificate and hostname checks are disabled for this request only: the probe reads one header
 * and sends no credentials, and field sources serve streams from bare IPs with self-signed certs.
 * Redirects are not followed, and loopback, link-local, any-local and multicast targets are refused
 * so the probe can't be aimed at the host itself or a cloud metadata endpoint.
 *
 * <p>The target check is best-effort: the host is resolved once to check it and again to connect,
 * and private (site-local) ranges are deliberately allowed because field sources live on them.
 */
public class HttpContentTypeProbe implements ContentTypeProbe {

  private static final Logger log = LoggerFactory.getLogger(HttpContentTypeProbe.class);

  private final int timeoutMillis;
  private final SSLSocketFactory permissiveSocketFactory;

  public HttpContentTypeProbe(int timeoutMillis) {
    this.timeoutMillis = timeoutMillis;
    this.permissiveSocketFactory = permissiveSocketFactory();
  }

  @Override
  public Optional<String> contentType(URI uri) {
    HttpURLConnection connection = null;
    try {
      if (isForbiddenTarget(uri.getHost())) {
        log.debug("Refusing to probe forbidden host: {}", uri.getHost());
        return Optional.empty();
      }
      connection = (HttpURLConnection) uri.toURL().openConnection();
      connection.setInstanceFollowRedirects(false);
      connection.setConnectTimeout(timeoutMillis);
      connection.setReadTimeout(timeoutMillis);
      connection.setRequestMethod("GET");
      if (connection instanceof HttpsURLConnection https) {
        https.setSSLSocketFactory(permissiveSocketFactory);
        https.setHostnameVerifier((hostname, session) -> true);
      }
      // An error page's Content-Type says nothing about the stream, so only a 2xx counts.
      if (connection.getResponseCode() / 100 != 2) return Optional.empty();
      return Optional.ofNullable(connection.getContentType());
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Content-Type probe failed for host={}: {}", uri.getHost(), e.getClass().getSimpleName());
      return Optional.empty();
    } finally {
      if (connection != null) connection.disconnect();
    }
  }

  static boolean isForbiddenTarget(String host) throws UnknownHostException {
    if (host == null || host.isBlank()) return true;
    for (var address : InetAddress.getAllByName(host)) {
      if (address.isLoopbackAddress()
          || address.isLinkLocalAddress()
          || address.isAnyLocalAddress()
          || address.isMulticastAddress()) {
        return true;
      }
    }
    return false;
  }

  private static SSLSocketFactory permissiveSocketFactory() {
    try {
      var context = SSLContext.getInstance("TLS");
      context.init(null, new TrustManager[] {new TrustAllManager()}, new SecureRandom());
      return context.getSocketFactory();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("Could not build probe TLS context", e);
    }
  }

  @SuppressWarnings("java:S4830")
  private static final class TrustAllManager implements X509TrustManager {
    @Override
    public void checkClientTrusted(X509Certificate[] chain, String authType) {}

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String authType) {}

    @Override
    public X509Certificate[] getAcceptedIssuers() {
      return new X509Certificate[0];
    }
  }
}
