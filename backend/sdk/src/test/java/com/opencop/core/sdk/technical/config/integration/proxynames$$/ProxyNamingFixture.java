// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration.proxynames$$;

import com.opencop.core.sdk.business.model.integration.Integration;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import java.util.concurrent.atomic.AtomicInteger;
import org.aopalliance.intercept.MethodInterceptor;
import org.springframework.aop.framework.Advised;
import org.springframework.aop.framework.ProxyFactory;

public final class ProxyNamingFixture {
  private ProxyNamingFixture() {}

  public static Integration opaqueProxy(AtomicInteger invocations) {
    var factory = new ProxyFactory(new NativeIntegration());
    factory.setInterfaces(Integration.class, PackageMarker.class, Advised.class);
    factory.setOpaque(true);
    factory.addAdvice(
        (MethodInterceptor)
            invocation -> {
              invocations.incrementAndGet();
              return invocation.proceed();
            });
    return (Integration) factory.getProxy();
  }
}

// A nonpublic interface requires the JDK to define its generated proxy in this package.
interface PackageMarker {}
