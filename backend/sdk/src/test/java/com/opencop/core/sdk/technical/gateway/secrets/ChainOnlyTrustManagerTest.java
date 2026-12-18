// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.secrets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.net.Socket;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedTrustManager;
import javax.net.ssl.X509TrustManager;
import org.junit.jupiter.api.Test;

class ChainOnlyTrustManagerTest {

  private static final X509Certificate[] CHAIN = new X509Certificate[0];
  private static final String AUTH_TYPE = "RSA";

  private final X509ExtendedTrustManager delegate = mock(X509ExtendedTrustManager.class);
  private final X509ExtendedTrustManager chainOnly =
      (X509ExtendedTrustManager) ChainOnlyTrustManager.wrap(new TrustManager[] {delegate})[0];

  @Test
  void checksAServerOnAnEngineByItsChainWithoutTheHostname() throws Exception {
    var engine = mock(SSLEngine.class);

    chainOnly.checkServerTrusted(CHAIN, AUTH_TYPE, engine);

    verify(delegate).checkServerTrusted(CHAIN, AUTH_TYPE);
    verify(delegate, never()).checkServerTrusted(any(), any(), any(SSLEngine.class));
  }

  @Test
  void checksAServerOnASocketByItsChainWithoutTheHostname() throws Exception {
    var socket = mock(Socket.class);

    chainOnly.checkServerTrusted(CHAIN, AUTH_TYPE, socket);

    verify(delegate).checkServerTrusted(CHAIN, AUTH_TYPE);
    verify(delegate, never()).checkServerTrusted(any(), any(), any(Socket.class));
  }

  @Test
  void aChainTheDelegateRefusesIsRefused() throws Exception {
    doThrow(new CertificateException("untrusted"))
        .when(delegate)
        .checkServerTrusted(CHAIN, AUTH_TYPE);

    assertThatThrownBy(() -> chainOnly.checkServerTrusted(CHAIN, AUTH_TYPE, mock(SSLEngine.class)))
        .isInstanceOf(CertificateException.class);
  }

  @Test
  void keepsTheDelegatesIssuers() {
    var issuers = new X509Certificate[0];
    when(delegate.getAcceptedIssuers()).thenReturn(issuers);

    assertThat(chainOnly.getAcceptedIssuers()).isSameAs(issuers);
  }

  @Test
  void leavesAManagerOfAnotherKindAsItIs() {
    var other = mock(TrustManager.class);

    var wrapped = ChainOnlyTrustManager.wrap(new TrustManager[] {other, delegate});

    assertThat(wrapped[0]).isSameAs(other);
    assertThat(wrapped[1]).isInstanceOf(X509TrustManager.class).isNotSameAs(delegate);
  }
}
