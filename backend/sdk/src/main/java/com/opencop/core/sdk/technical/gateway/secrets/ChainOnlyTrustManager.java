// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.secrets;

import java.net.Socket;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedTrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Trusts a peer by its certificate chain alone, for a connection that turns hostname verification
 * off. A client that cannot be told to skip the hostname, such as Java's HTTP client, asks the
 * trust manager to check it as part of the handshake; this one leaves it out and checks the chain
 * as the delegate would.
 */
final class ChainOnlyTrustManager extends X509ExtendedTrustManager {

  private final X509TrustManager delegate;

  private ChainOnlyTrustManager(X509TrustManager delegate) {
    this.delegate = delegate;
  }

  /** The managers, each X.509 one checking chains only; any other kind is kept as it is. */
  static TrustManager[] wrap(TrustManager[] managers) {
    var wrapped = new TrustManager[managers.length];
    for (var i = 0; i < managers.length; i++) {
      wrapped[i] =
          managers[i] instanceof X509TrustManager x509
              ? new ChainOnlyTrustManager(x509)
              : managers[i];
    }
    return wrapped;
  }

  @Override
  public void checkClientTrusted(X509Certificate[] chain, String authType)
      throws CertificateException {
    delegate.checkClientTrusted(chain, authType);
  }

  @Override
  public void checkServerTrusted(X509Certificate[] chain, String authType)
      throws CertificateException {
    delegate.checkServerTrusted(chain, authType);
  }

  @Override
  public void checkClientTrusted(X509Certificate[] chain, String authType, Socket socket)
      throws CertificateException {
    delegate.checkClientTrusted(chain, authType);
  }

  @Override
  public void checkServerTrusted(X509Certificate[] chain, String authType, Socket socket)
      throws CertificateException {
    delegate.checkServerTrusted(chain, authType);
  }

  @Override
  public void checkClientTrusted(X509Certificate[] chain, String authType, SSLEngine engine)
      throws CertificateException {
    delegate.checkClientTrusted(chain, authType);
  }

  @Override
  public void checkServerTrusted(X509Certificate[] chain, String authType, SSLEngine engine)
      throws CertificateException {
    delegate.checkServerTrusted(chain, authType);
  }

  @Override
  public X509Certificate[] getAcceptedIssuers() {
    return delegate.getAcceptedIssuers();
  }
}
