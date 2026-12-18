// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import com.opencop.core.sdk.business.model.integration.Integration;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.integration.nominatim.business.model.NominatimIntegration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.FactoryBean;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinitionHolder;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.beans.factory.support.RootBeanDefinition;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.support.GenericApplicationContext;

@ExtendWith(OutputCaptureExtension.class)
class IntegrationContributionFactoryMetadataIT {
  private static final String EXPECTED_UNKNOWN = "unknown";
  private static final String LAZY_OWNER = "lazyOwner";
  private static final String LAZY_CONTRIBUTION = "lazyContribution";
  private static final String UNAVAILABLE = "unavailable";
  private static final String RESOLUTION_SUMMARY =
      "nonabstract bean definition(s) with unresolved product types";
  private static final String UNRESOLVED_NAMES = "Bean definitions with unresolved product types: ";

  private final Logger definitionLogger =
      (Logger) LoggerFactory.getLogger(IntegrationContributionDefinitionReporter.class);
  private Level logLevel;

  @BeforeEach
  void enableDefinitionDetails() {
    logLevel = definitionLogger.getLevel();
    definitionLogger.setLevel(Level.DEBUG);
  }

  @AfterEach
  void restoreDefinitionLogLevel() {
    definitionLogger.setLevel(logLevel);
  }

  @Test
  void directlyRegisteredSingleton_hasNoDeclarationSource(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var integration = new NativeIntegration();
    beanFactory.registerSingleton("directIntegration", integration);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "Integration contribution match bean=directIntegration"
                + " capabilities=INTEGRATION_IDENTITY(Integration) type="
                + integration.getClass().getName()
                + " lazy=false declaredBy="
                + EXPECTED_UNKNOWN
                + " declarationSource="
                + EXPECTED_UNKNOWN
                + " declarationSourceBasis=UNKNOWN");
  }

  @Test
  void reporters_sanitizeControlCharactersInBeanNames(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var contribution = new NativeIntegration();
    var contributionName = "integration\nline\r\u001B\u202E";
    var unresolvedName = "unresolved\nline\u0007\u2028";
    beanFactory.registerSingleton(contributionName, contribution);
    beanFactory.registerBeanDefinition(
        unresolvedName, new RootBeanDefinition(UnknownProductOwner.class));
    beanFactory.registerBeanDefinition(
        "unresolved,second", new RootBeanDefinition(UnknownProductOwner.class));
    beanFactory.registerBeanDefinition(
        "unresolved[third]", new RootBeanDefinition(UnknownProductOwner.class));

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);
    new IntegrationContributionInstanceReporter()
        .postProcessAfterInitialization(contribution, contributionName);

    assertThat(output.getOut())
        .contains(
            "Integration contribution match bean=integration?line??? capabilities=",
            "Integration contribution instance bean=integration?line??? capabilities=",
            UNRESOLVED_NAMES + "[unresolved?line??, \"unresolved,second\", \"unresolved[third]\"]")
        .doesNotContain(contributionName, unresolvedName, "\u001B", "\u202E", "\u0007", "\u2028");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void unavailableDeclaringClass_recordsUnknownSourceAndContinuesReporting(
      boolean linkageFailure, CapturedOutput output) {
    var beanFactory = beanFactoryWithUnavailableDeclaringClass(linkageFailure);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "declaredBy="
                + NativeIntegration.class.getName()
                + " declarationSource="
                + EXPECTED_UNKNOWN
                + " declarationSourceBasis=NAME_LOOKUP",
            "declaredBy="
                + NominatimIntegration.class.getName()
                + " declarationSource="
                + NominatimIntegration.class.getProtectionDomain().getCodeSource().getLocation()
                + " declarationSourceBasis=RESOLVED_CLASS");
  }

  private static DefaultListableBeanFactory beanFactoryWithUnavailableDeclaringClass(
      boolean linkageFailure) {
    var beanFactory = new DefaultListableBeanFactory();
    beanFactory.setBeanClassLoader(
        new ClassLoader(NativeIntegration.class.getClassLoader()) {
          @Override
          protected Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
            if (name.equals(NativeIntegration.class.getName())) {
              if (linkageFailure) {
                throw new NoClassDefFoundError(name);
              }
              throw new ClassNotFoundException(name);
            }
            return super.loadClass(name, resolve);
          }
        });
    var unresolved = new RootBeanDefinition();
    unresolved.setBeanClassName(NativeIntegration.class.getName());
    unresolved.setTargetType(NativeIntegration.class);
    beanFactory.registerBeanDefinition("aIntegration", unresolved);
    beanFactory.registerBeanDefinition(
        "bIntegration", new RootBeanDefinition(NominatimIntegration.class));
    return beanFactory;
  }

  @Test
  void existingFactoryTypeMetadata_isQueriedWithoutCreatingTheProduct(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var factory = new ChangingTypeFactory();
    beanFactory.registerSingleton("changingType", factory);
    beanFactory.registerSingleton("knownIntegration", new NominatimIntegration());

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(factory.typeQueries).isGreaterThan(1);
    assertThat(factory.productRequests).isZero();
    assertThat(output.getOut())
        .contains(
            "bean=changingType capabilities=INTEGRATION_IDENTITY(Integration) type="
                + EXPECTED_UNKNOWN,
            "bean=knownIntegration capabilities=INTEGRATION_IDENTITY(Integration) type="
                + NominatimIntegration.class.getName());
  }

  @Test
  void classlessSupplier_reportsUnknownDeclarationWithoutCreatingTheProduct(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var supplierCalls = new AtomicInteger();
    var definition = new RootBeanDefinition();
    definition.setTargetType(NativeIntegration.class);
    definition.setLazyInit(true);
    definition.setInstanceSupplier(
        () -> {
          supplierCalls.incrementAndGet();
          return new NativeIntegration();
        });
    beanFactory.registerBeanDefinition("supplierOnly", definition);

    assertThat(definition.getBeanClassName()).isNull();
    assertThat(definition.getFactoryMethodName()).isNull();
    assertThat(beanFactory.getBeanNamesForType(Integration.class, true, false))
        .containsExactly("supplierOnly");

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "bean=supplierOnly capabilities=INTEGRATION_IDENTITY(Integration) type="
                + NativeIntegration.class.getName()
                + " lazy=true declaredBy="
                + EXPECTED_UNKNOWN
                + " declarationSource="
                + EXPECTED_UNKNOWN
                + " declarationSourceBasis=UNKNOWN");
    assertThat(supplierCalls).hasValue(0);
  }

  @Test
  void unresolvedNamedFactory_reportsUnknownDeclarationAndRetainsLazyProduct(
      CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var factory = new OpaqueFactory();
    beanFactory.registerSingleton("opaqueFactory", factory);
    var definition = new RootBeanDefinition();
    definition.setTargetType(NativeIntegration.class);
    definition.setFactoryBeanName("opaqueFactory");
    definition.setFactoryMethodName("create");
    definition.setLazyInit(true);
    beanFactory.registerBeanDefinition("hintedProduct", definition);
    beanFactory.registerSingleton("knownIntegration", new NominatimIntegration());

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "bean=hintedProduct capabilities=INTEGRATION_IDENTITY(Integration) type="
                + NativeIntegration.class.getName()
                + " lazy=true declaredBy="
                + EXPECTED_UNKNOWN
                + " declarationSource="
                + EXPECTED_UNKNOWN
                + " declarationSourceBasis=UNKNOWN",
            "bean=knownIntegration capabilities=INTEGRATION_IDENTITY(Integration)");
    assertThat(factory.productRequests).isZero();
    assertThat(beanFactory.getBean("hintedProduct")).isInstanceOf(NativeIntegration.class);
    assertThat(factory.productRequests).isEqualTo(1);
  }

  @Test
  void annotatedFactoryMethod_reportsMetadataWithoutResolvingTheFactoryMethod(
      CapturedOutput output) {
    var productConstructions = new AtomicInteger();
    var productName = "annotatedProduct";
    try (var context = new AnnotationConfigApplicationContext()) {
      context.registerBean(
          AnnotatedFactory.class, () -> new AnnotatedFactory(productConstructions));
      context.addBeanFactoryPostProcessor(
          beanFactory -> reportWithoutCachedMethod(beanFactory, productName));
      context.refresh();

      assertThat(output.getOut())
          .contains(
              "bean="
                  + productName
                  + " capabilities=INTEGRATION_IDENTITY(Integration) type="
                  + NativeIntegration.class.getName()
                  + " lazy=true declaredBy="
                  + AnnotatedFactory.class.getName()
                  + " declarationSource="
                  + AnnotatedFactory.class.getProtectionDomain().getCodeSource().getLocation());
      assertThat(productConstructions).hasValue(0);
    }
  }

  private static void reportWithoutCachedMethod(
      ConfigurableListableBeanFactory beanFactory, String productName) {
    var definition = (RootBeanDefinition) beanFactory.getBeanDefinition(productName);
    definition.setTargetType(NativeIntegration.class);
    definition.setResolvedFactoryMethod(null);
    beanFactory.clearMetadataCache();
    var merged = (RootBeanDefinition) beanFactory.getMergedBeanDefinition(productName);
    assertThat(merged).isInstanceOf(AnnotatedBeanDefinition.class);
    assertThat(merged.getResolvedFactoryMethod()).isNull();

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(merged.getResolvedFactoryMethod()).isNull();
  }

  @Configuration(proxyBeanMethods = false)
  static class AnnotatedFactory {
    private final AtomicInteger productConstructions;

    AnnotatedFactory(AtomicInteger productConstructions) {
      this.productConstructions = productConstructions;
    }

    @Bean
    @Lazy
    NativeIntegration annotatedProduct() {
      productConstructions.incrementAndGet();
      return new NativeIntegration();
    }
  }

  @Test
  void inheritedProgrammaticFactoryMethod_reportsTheActualDeclaringClass(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var contribution = new RootBeanDefinition(ChildStaticFactory.class);
    contribution.setFactoryMethodName("create");
    beanFactory.registerBeanDefinition("inheritedFactoryProduct", contribution);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains("bean=inheritedFactoryProduct capabilities=INTEGRATION_IDENTITY(Integration)")
        .contains(
            "declaredBy="
                + ParentStaticFactory.class.getName()
                + " declarationSource="
                + ParentStaticFactory.class.getProtectionDomain().getCodeSource().getLocation());
  }

  public static class ParentStaticFactory {
    public static NativeIntegration create() {
      return new NativeIntegration();
    }
  }

  public static class ChildStaticFactory extends ParentStaticFactory {}

  static final class ChangingTypeFactory implements FactoryBean<Object> {
    private int typeQueries;
    private int productRequests;

    @Override
    public Object getObject() {
      productRequests++;
      return new NativeIntegration();
    }

    @Override
    public Class<?> getObjectType() {
      return typeQueries++ == 0 ? NativeIntegration.class : null;
    }
  }

  static final class OpaqueFactory implements FactoryBean<Object> {
    private int productRequests;

    @Override
    public Object getObject() {
      productRequests++;
      return new PlainFactory();
    }

    @Override
    public Class<?> getObjectType() {
      return null;
    }
  }

  static final class PlainFactory {
    public NativeIntegration create() {
      return new NativeIntegration();
    }
  }

  @Test
  void reporting_doesNotConstructALazyFactoryOwnerWithAnUnknownProduct(CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var ownerConstructions = new AtomicInteger();
    var owner = new RootBeanDefinition(UnknownProductOwner.class);
    owner.setInstanceSupplier(
        () -> new UnknownProductOwner<>(PlainFactory::new, ownerConstructions));
    owner.setLazyInit(true);
    beanFactory.registerBeanDefinition(LAZY_OWNER, owner);

    var product = new RootBeanDefinition();
    product.setFactoryBeanName(LAZY_OWNER);
    product.setFactoryMethodName("create");
    product.setLazyInit(true);
    beanFactory.registerBeanDefinition(LAZY_CONTRIBUTION, product);

    assertThat(beanFactory.getBeanNamesForType(Integration.class, true, false)).isEmpty();
    assertThat(beanFactory.getBeanNamesForType(Object.class, true, false))
        .containsExactly("&" + LAZY_OWNER);
    assertThat(ownerConstructions).hasValue(0);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(ownerConstructions).hasValue(0);
    assertThat(output.getOut()).contains("2 " + RESOLUTION_SUMMARY);
    assertThat(output.getOut().lines().filter(line -> line.contains(UNRESOLVED_NAMES)))
        .singleElement()
        .asString()
        .endsWith(UNRESOLVED_NAMES + "[" + LAZY_OWNER + ", " + LAZY_CONTRIBUTION + "]");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void decoratedContribution_reportsTheKnownTypeWithoutCreatingTheLazyOwner(
      boolean factory, CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var ownerConstructions = new AtomicInteger();
    var owner = new RootBeanDefinition(UnknownProductOwner.class);
    owner.setInstanceSupplier(
        () -> new UnknownProductOwner<>(PlainFactory::new, ownerConstructions));
    owner.setLazyInit(true);
    beanFactory.registerBeanDefinition(LAZY_OWNER, owner);

    var target = new RootBeanDefinition();
    target.setFactoryBeanName(LAZY_OWNER);
    target.setFactoryMethodName("create");
    target.setLazyInit(true);
    var name = "decoratedContribution";
    var decorated =
        new RootBeanDefinition(factory ? TypedIntegrationFactory.class : NativeIntegration.class);
    decorated.setLazyInit(true);
    decorated.setDecoratedDefinition(new BeanDefinitionHolder(target, "decoratedTarget"));
    beanFactory.registerBeanDefinition(name, decorated);
    assertThat(beanFactory.getBeanNamesForType(Integration.class, true, false))
        .containsExactly(name);
    assertThat(ownerConstructions).hasValue(0);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "bean="
                + name
                + " capabilities=INTEGRATION_IDENTITY(Integration) type="
                + NativeIntegration.class.getName()
                + " lazy=true");
    assertThat(ownerConstructions).hasValue(0);
    assertThat(beanFactory.containsSingleton(name)).isFalse();
  }

  static final class TypedIntegrationFactory implements FactoryBean<NativeIntegration> {
    @Override
    public NativeIntegration getObject() {
      throw new AssertionError("reporting must not construct the product");
    }

    @Override
    public Class<?> getObjectType() {
      return NativeIntegration.class;
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void dereferencedFactoryCapability_reportsTheFactoryAndAccountsForProductVisibility(
      boolean unknownProduct, CapturedOutput output) {
    var beanFactory = new DefaultListableBeanFactory();
    var factoryName = "factoryCapability";
    var factoryType = unknownProduct ? FactoryCapability.class : KnownFactoryCapability.class;
    var factoryConstructions = new AtomicInteger();
    var productRequests = new AtomicInteger();
    var definition = new RootBeanDefinition(factoryType);
    definition.setInstanceSupplier(
        () -> {
          factoryConstructions.incrementAndGet();
          return unknownProduct
              ? new FactoryCapability<>(productRequests)
              : new KnownFactoryCapability(productRequests);
        });
    definition.setLazyInit(true);
    beanFactory.registerBeanDefinition(factoryName, definition);

    assertThat(beanFactory.getBeanNamesForType(Integration.class, true, false))
        .containsExactly("&" + factoryName);
    assertThat(beanFactory.getBeanNamesForType(Object.class, true, false))
        .containsExactly(unknownProduct ? "&" + factoryName : factoryName);

    new IntegrationContributionDefinitionReporter().postProcessBeanFactory(beanFactory);

    assertThat(output.getOut())
        .contains(
            "bean=&"
                + factoryName
                + " capabilities=INTEGRATION_IDENTITY(Integration) type="
                + factoryType.getName()
                + " lazy=true declaredBy="
                + factoryType.getName()
                + " declarationSource="
                + factoryType.getProtectionDomain().getCodeSource().getLocation());
    if (unknownProduct) {
      assertThat(output.getOut()).contains("1 " + RESOLUTION_SUMMARY);
      assertThat(output.getOut().lines().filter(line -> line.contains(UNRESOLVED_NAMES)))
          .singleElement()
          .asString()
          .endsWith(UNRESOLVED_NAMES + "[" + factoryName + "]");
    } else {
      assertThat(output.getOut()).doesNotContain(RESOLUTION_SUMMARY, UNRESOLVED_NAMES);
    }
    assertThat(factoryConstructions).hasValue(0);
    assertThat(productRequests).hasValue(0);
    assertThat(beanFactory.containsSingleton(factoryName)).isFalse();
  }

  @Test
  void missingLazyClass_canRefreshWithAndWithoutTheReporter(CapturedOutput output) {
    try (var control = contextWithMissingLazyClass(false);
        var reported = contextWithMissingLazyClass(true)) {
      control.refresh();
      reported.refresh();
      assertThat(control.isActive()).isTrue();
      assertThat(reported.isActive()).isTrue();
      assertThat(control.getBeanFactory().containsSingleton(UNAVAILABLE)).isFalse();
      assertThat(reported.getBeanFactory().containsSingleton(UNAVAILABLE)).isFalse();
    }
    assertThat(output.getOut()).contains("1 " + RESOLUTION_SUMMARY);
    assertThat(output.getOut().lines().filter(line -> line.contains(UNRESOLVED_NAMES)))
        .singleElement()
        .asString()
        .endsWith(UNRESOLVED_NAMES + "[" + UNAVAILABLE + "]");
  }

  private static GenericApplicationContext contextWithMissingLazyClass(boolean report) {
    var beanFactory = new DefaultListableBeanFactory();
    beanFactory.setAllowEagerClassLoading(false);
    var definition = new RootBeanDefinition();
    definition.setBeanClassName("missing.UndefinedPlugin");
    definition.setLazyInit(true);
    beanFactory.registerBeanDefinition(UNAVAILABLE, definition);
    var context = new GenericApplicationContext(beanFactory);
    if (report) {
      context.addBeanFactoryPostProcessor(new IntegrationContributionDefinitionReporter());
    }
    return context;
  }

  static final class UnknownProductOwner<T> implements FactoryBean<T> {
    private final Supplier<T> createProduct;

    UnknownProductOwner(Supplier<T> createProduct, AtomicInteger constructions) {
      this.createProduct = createProduct;
      constructions.incrementAndGet();
    }

    @Override
    public T getObject() {
      return createProduct.get();
    }

    @Override
    public Class<?> getObjectType() {
      return null;
    }
  }

  static class FactoryCapability<T> implements FactoryBean<T>, Integration {
    private final AtomicInteger productRequests;

    FactoryCapability(AtomicInteger productRequests) {
      this.productRequests = productRequests;
    }

    @Override
    public T getObject() {
      productRequests.incrementAndGet();
      return null;
    }

    @Override
    public Class<?> getObjectType() {
      return null;
    }

    @Override
    public UUID id() {
      throw new AssertionError("reporting must not call id()");
    }

    @Override
    public String name() {
      throw new AssertionError("reporting must not call name()");
    }

    @Override
    public String description() {
      throw new AssertionError("reporting must not call description()");
    }
  }

  static final class KnownFactoryCapability extends FactoryCapability<String> {
    KnownFactoryCapability(AtomicInteger productRequests) {
      super(productRequests);
    }

    @Override
    public Class<?> getObjectType() {
      return String.class;
    }
  }
}
