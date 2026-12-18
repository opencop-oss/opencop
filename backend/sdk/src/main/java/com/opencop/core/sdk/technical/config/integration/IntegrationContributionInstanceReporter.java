// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static com.opencop.core.sdk.technical.config.integration.IntegrationContributionContracts.logField;

import java.lang.reflect.Proxy;
import org.jspecify.annotations.NonNull;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.util.ClassUtils;

/**
 * Logs each integration contribution object as Spring finishes initializing it, with the class that
 * implements it and that class's observed code source. Inherited methods may have been loaded from
 * another source. See {@link IntegrationContributionContracts}.
 *
 * <p>An observation describes the object at this callback: a lazy contribution is observed only
 * when first used, a factory bean's product is observed under the factory bean's name, and a post
 * processor running later may still replace the object. For class-based Spring proxies, the
 * reporter uses the superclass. JDK interface proxies are identified by their proxy class and have
 * an unknown implementation source. Invoking a proxy metadata method could initialize its target,
 * so the reporter makes no calls on these proxies. It calls no capability methods and keeps no
 * state.
 *
 * <p>This processor stays unordered so Spring's ordinary ordered auto-proxy creators can wrap beans
 * before the reporter observes them.
 */
final class IntegrationContributionInstanceReporter implements BeanPostProcessor {

  private static final Logger log =
      LoggerFactory.getLogger(IntegrationContributionInstanceReporter.class);

  @Override
  public Object postProcessAfterInitialization(@NonNull Object bean, @NonNull String beanName) {
    var contracts =
        IntegrationContributionContracts.matching(contract -> contract.isInstance(bean));
    if (contracts.isEmpty()) {
      return bean;
    }

    var runtimeClass = bean.getClass();
    var interfaceProxy = Proxy.isProxyClass(runtimeClass);
    var classProxy = !interfaceProxy && AopUtils.isCglibProxy(bean);
    var implementation = classProxy ? ClassUtils.getUserClass(runtimeClass) : runtimeClass;
    log.info(
        "Integration contribution instance bean={} capabilities={} implementation={}"
            + " implementationSource={}{}",
        logField(beanName),
        IntegrationContributionContracts.describe(contracts),
        logField(implementation.getName()),
        interfaceProxy
            ? IntegrationContributionContracts.UNKNOWN
            : logField(IntegrationContributionContracts.codeSource(implementation)),
        interfaceProxy || classProxy ? " proxy=" + logField(runtimeClass.getName()) : "");
    return bean;
  }
}
