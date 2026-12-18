// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static com.opencop.core.sdk.technical.config.integration.IntegrationContributionContracts.UNKNOWN;
import static com.opencop.core.sdk.technical.config.integration.IntegrationContributionContracts.logField;
import static com.opencop.core.sdk.technical.config.integration.IntegrationContributionContracts.logValue;

import com.opencop.core.sdk.technical.config.integration.IntegrationContributionContracts.Contract;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.TreeMap;
import org.jspecify.annotations.NonNull;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.BeanFactoryUtils;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.AbstractBeanDefinition;
import org.springframework.beans.factory.support.RootBeanDefinition;
import org.springframework.core.type.MethodMetadata;
import org.springframework.core.type.StandardMethodMetadata;
import org.springframework.util.ClassUtils;

/**
 * Logs capability matches visible to the bean factory during post-processing, including existing
 * singletons. Failures before this callback can prevent the report.
 *
 * <p>Each match includes the currently visible type and available declaration metadata. A separate
 * count covers all nonabstract definitions whose product types are unavailable to non-eager bulk
 * lookup. A declaration's source can differ from the implementation source observed by the {@link
 * IntegrationContributionInstanceReporter}.
 *
 * <p>Type queries do not eagerly initialize beans or call capability methods. Spring may query the
 * type metadata of an existing factory bean. Reading a declaration class's code source does not
 * initialize the class.
 */
final class IntegrationContributionDefinitionReporter implements BeanFactoryPostProcessor {

  private static final Logger log =
      LoggerFactory.getLogger(IntegrationContributionDefinitionReporter.class);

  @Override
  public void postProcessBeanFactory(@NonNull ConfigurableListableBeanFactory beanFactory) {
    var contractsByBean = new TreeMap<String, List<Contract>>();
    for (var contract : IntegrationContributionContracts.ALL) {
      for (var beanName : beanFactory.getBeanNamesForType(contract.type(), true, false)) {
        contractsByBean.computeIfAbsent(beanName, _ -> new ArrayList<>()).add(contract);
      }
    }

    log.info(
        "Integration contribution capability matches: {} bean(s) visible during bean factory post-processing",
        contractsByBean.size());
    contractsByBean.forEach((beanName, contracts) -> logMatch(beanFactory, beanName, contracts));

    var unresolved = unresolvedDefinitions(beanFactory);
    if (!unresolved.isEmpty()) {
      log.info(
          "Integration contribution report: {} nonabstract bean definition(s) with unresolved product types",
          unresolved.size());
      log.atDebug()
          .setMessage("Bean definitions with unresolved product types: {}")
          .addArgument(
              () ->
                  unresolved.stream().map(IntegrationContributionContracts::logListEntry).toList())
          .log();
    }
  }

  private static void logMatch(
      ConfigurableListableBeanFactory beanFactory, String beanName, List<Contract> contracts) {
    var type = beanFactory.getType(beanName, false);
    var declaration = declaration(beanFactory, beanName);
    log.info(
        "Integration contribution match bean={} capabilities={} type={} lazy={}"
            + " declaredBy={} declarationSource={} declarationSourceBasis={}",
        logField(beanName),
        IntegrationContributionContracts.describe(contracts),
        type == null ? UNKNOWN : logField(type.getName()),
        declaration.lazy(),
        logField(declaration.declaringClass()),
        logField(declaration.source()),
        declaration.sourceBasis());
  }

  private enum SourceBasis {
    /** Uses Spring's exact resolved declaring class. Its code source may be unknown. */
    RESOLVED_CLASS,
    /**
     * Looks up the declaring class by binary name with the bean factory's class loader. The source
     * may come from a different loaded copy of the class or be unknown.
     */
    NAME_LOOKUP,
    /** The declaring class name is unavailable, so the declaration source is also unknown. */
    UNKNOWN
  }

  private record Declaration(
      boolean lazy, String declaringClass, String source, SourceBasis sourceBasis) {}

  private static Declaration declaration(
      ConfigurableListableBeanFactory beanFactory, String beanName) {
    var definitionName = BeanFactoryUtils.transformedBeanName(beanName);
    if (!beanFactory.containsBeanDefinition(definitionName)) {
      // Registered directly as an object: there is no declaration to describe.
      return new Declaration(false, UNKNOWN, UNKNOWN, SourceBasis.UNKNOWN);
    }
    var definition = beanFactory.getMergedBeanDefinition(definitionName);
    var declaringClass = declaringClass(definition);
    if (declaringClass == null) {
      return new Declaration(definition.isLazyInit(), UNKNOWN, UNKNOWN, SourceBasis.UNKNOWN);
    }
    var resolvedClass = declaringClass.type();
    if (resolvedClass != null) {
      return new Declaration(
          definition.isLazyInit(),
          declaringClass.name(),
          IntegrationContributionContracts.codeSource(resolvedClass),
          SourceBasis.RESOLVED_CLASS);
    }
    return new Declaration(
        definition.isLazyInit(),
        declaringClass.name(),
        declarationSourceByName(beanFactory, declaringClass.name()),
        SourceBasis.NAME_LOOKUP);
  }

  private record DeclaringClass(String name, @Nullable Class<?> type) {}

  /** Retains resolved class identity even when the context loader knows the same binary name. */
  private static @Nullable DeclaringClass declaringClass(BeanDefinition definition) {
    var cachedMethodOwner = resolvedFactoryMethodDeclaringClass(definition);
    var metadata =
        definition instanceof AnnotatedBeanDefinition annotated
            ? annotated.getFactoryMethodMetadata()
            : null;
    if (metadata != null) {
      return declaringClass(metadata, cachedMethodOwner);
    }
    if (definition.getFactoryMethodName() != null) {
      return cachedMethodOwner == null
          ? null
          : new DeclaringClass(cachedMethodOwner.getName(), cachedMethodOwner);
    }
    if (definition instanceof AbstractBeanDefinition resolved && resolved.hasBeanClass()) {
      var type = resolved.getBeanClass();
      return new DeclaringClass(type.getName(), type);
    }
    var name = definition.getBeanClassName();
    return name == null ? null : new DeclaringClass(name, null);
  }

  private static @Nullable Class<?> resolvedFactoryMethodDeclaringClass(BeanDefinition definition) {
    if (definition instanceof RootBeanDefinition merged) {
      var method = merged.getResolvedFactoryMethod();
      if (method != null) {
        return method.getDeclaringClass();
      }
    }
    return null;
  }

  private static DeclaringClass declaringClass(
      MethodMetadata metadata, @Nullable Class<?> cachedMethodOwner) {
    var name = metadata.getDeclaringClassName();
    var methodOwner =
        metadata instanceof StandardMethodMetadata standard
            ? standard.getIntrospectedMethod().getDeclaringClass()
            : cachedMethodOwner;
    return new DeclaringClass(
        name, methodOwner != null && name.equals(methodOwner.getName()) ? methodOwner : null);
  }

  private static String declarationSourceByName(
      ConfigurableListableBeanFactory beanFactory, String className) {
    try {
      // ClassUtils.forName loads without initializing, so no static initializer runs.
      var declaringClass = ClassUtils.forName(className, beanFactory.getBeanClassLoader());
      return IntegrationContributionContracts.codeSource(declaringClass);
    } catch (ClassNotFoundException | LinkageError exception) {
      log.debug(
          "Cannot resolve integration contribution declaration source for {}",
          logValue(className),
          exception);
      return UNKNOWN;
    }
  }

  private static List<String> unresolvedDefinitions(ConfigurableListableBeanFactory beanFactory) {
    // A direct getType lookup may load classes or initialize a named factory owner.
    // A dereferenced factory match describes the factory instead of its product.
    var knownProducts = new HashSet<String>();
    for (var name : beanFactory.getBeanNamesForType(Object.class, true, false)) {
      if (!BeanFactoryUtils.isFactoryDereference(name)) {
        knownProducts.add(name);
      }
    }
    var unresolved = new ArrayList<String>();
    for (var beanName : beanFactory.getBeanDefinitionNames()) {
      if (!beanFactory.getBeanDefinition(beanName).isAbstract()
          && !knownProducts.contains(beanName)) {
        unresolved.add(beanName);
      }
    }
    return unresolved;
  }
}
