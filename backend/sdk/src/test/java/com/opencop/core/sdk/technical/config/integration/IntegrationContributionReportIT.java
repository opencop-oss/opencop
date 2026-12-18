// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.config.integration;

import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_BEHAVIOR;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_EXTENSION;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_INPUT;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_MAPPING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_SCHEMA;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_SETTINGS;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.EGRESS_MAPPING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.GEOCODING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.INGRESS_MAPPING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.business.model.integration.Integration;
import com.opencop.core.sdk.business.model.integration.geocoding.GeocoderDescriptor;
import com.opencop.core.sdk.business.registry.integration.geocoding.GeocoderRegistry;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.integration.nominatim.technical.config.NominatimGeocoderConfiguration;
import com.opencop.core.sdk.integration.nominatim.technical.config.NominatimGeocoderProperties;
import com.opencop.core.sdk.integration.nominatim.technical.config.NominatimIntegrationIdentityConfiguration;
import com.opencop.core.sdk.integration.nominatim.technical.geocoding.NominatimGeocoderCapability;
import com.opencop.core.sdk.ports.integration.geocoding.GeocoderCapability;
import com.opencop.core.sdk.technical.config.FrameworkCompatibleConfigurationBeanNameGenerator;
import com.opencop.core.sdk.technical.config.integration.geocoding.GeocoderRegistryConfiguration;
import com.opencop.core.sdk.technical.config.integration.proxynames$$.ProxyNamingFixture;
import java.io.IOException;
import java.lang.reflect.Method;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.CodeSource;
import java.security.SecureClassLoader;
import java.security.cert.Certificate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.jar.JarEntry;
import java.util.jar.JarOutputStream;
import java.util.regex.Pattern;
import org.aopalliance.intercept.MethodInterceptor;
import org.jspecify.annotations.NonNull;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.aop.framework.Advised;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.aop.support.AopUtils;
import org.springframework.aop.target.EmptyTargetSource;
import org.springframework.aop.target.LazyInitTargetSource;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.BeanCreationException;
import org.springframework.beans.factory.FactoryBean;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.annotation.AnnotatedGenericBeanDefinition;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.beans.factory.support.RootBeanDefinition;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.context.annotation.Lazy;
import org.springframework.core.Ordered;
import org.springframework.core.io.UrlResource;
import org.springframework.core.type.StandardMethodMetadata;
import org.springframework.core.type.classreading.SimpleMetadataReaderFactory;
import org.springframework.util.ReflectionUtils;

/**
 * The startup source report: what each phase claims, that it creates nothing and calls nothing, and
 * that its observations agree with the objects registries actually hold.
 *
 * <p>Fixture contributions fail on every method call, so a report that read plugin metadata would
 * fail the context. Construction counts are compared with a context that has no reporters, since
 * Spring itself may create factory beans during refresh.
 */
class IntegrationContributionReportIT {

  private static final String ARCHIVE_GEOCODER_BEAN = "annotatedArchiveGeocoder";
  private static final String DEFINITION = "Integration contribution match ";
  private static final String UNRESOLVED_COUNT = "Integration contribution report: ";
  private static final String UNRESOLVED_NAMES = "Bean definitions with unresolved product types: ";
  private static final String EXPECTED_UNKNOWN = "unknown";
  private static final String UNTYPED_FACTORY = "untypedGeocoderFactory";
  private static final String INSTANCE = "Integration contribution instance ";
  private static final Pattern REPORT_FIELD =
      Pattern.compile(
          " (?<key>\\w+)=(?:\"(?<quoted>(?:[^\"\\\\]|\\\\[\"\\\\])*)\"|(?<bare>[^ \"\\\\]+))(?= |$)");
  private static final Pattern REPORT_FIELD_ESCAPE = Pattern.compile("\\\\([\"\\\\])");

  // Hosts generate configuration bean names qualified by their declaring class.
  private static final String NOMINATIM_GEOCODER =
      NominatimGeocoderConfiguration.class.getName() + ".nominatimGeocoder";
  private static final String NOMINATIM_INTEGRATION =
      NominatimIntegrationIdentityConfiguration.class.getName() + ".nominatimIntegration";

  private static final AtomicInteger eagerConstructions = new AtomicInteger();
  private static final AtomicInteger lazyConstructions = new AtomicInteger();
  private static final AtomicInteger factoryConstructions = new AtomicInteger();
  private static final AtomicInteger productConstructions = new AtomicInteger();

  private final ListAppender<ILoggingEvent> logs = new ListAppender<>();
  private final Map<Logger, Level> previousLevels = new LinkedHashMap<>();

  @BeforeEach
  void captureReports() {
    eagerConstructions.set(0);
    lazyConstructions.set(0);
    factoryConstructions.set(0);
    productConstructions.set(0);
    logs.start();
    for (var type :
        List.of(
            IntegrationContributionDefinitionReporter.class,
            IntegrationContributionInstanceReporter.class)) {
      var logger = (Logger) LoggerFactory.getLogger(type);
      previousLevels.put(logger, logger.getLevel());
      logger.setLevel(Level.DEBUG);
      logger.addAppender(logs);
    }
  }

  @AfterEach
  void releaseReports() {
    previousLevels.forEach(
        (logger, level) -> {
          logger.detachAppender(logs);
          logger.setLevel(level);
        });
    logs.stop();
  }

  // --- Through @EnableIntegrationCapabilities, with the SDK's own indexed geocoder ---

  @Test
  void enabledIndexedGeocoder_reportsDeclarationAndInstanceThatMatchTheRegistry() {
    geocodingContext()
        .withPropertyValues(
            NominatimGeocoderProperties.PREFIX + ".enabled=true",
            NominatimGeocoderProperties.PREFIX + ".base-url=http://localhost:9")
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              var registry = context.getBean(GeocoderRegistry.class);
              assertThat(registry.all()).hasSize(1);
              var geocoder = registry.all().getFirst();

              var definition = only(DEFINITION, NOMINATIM_GEOCODER);
              assertThat(definition)
                  .containsEntry("capabilities", "GEOCODING(GeocoderCapability)")
                  .containsEntry("type", GeocoderCapability.class.getName())
                  .containsEntry("lazy", "false")
                  .containsEntry("declaredBy", NominatimGeocoderConfiguration.class.getName())
                  .containsEntry("declarationSource", source(NominatimGeocoderConfiguration.class));

              var instance = only(INSTANCE, NOMINATIM_GEOCODER);
              assertThat(instance)
                  .containsEntry("capabilities", "GEOCODING(GeocoderCapability)")
                  .containsEntry("implementation", geocoder.getClass().getName())
                  .containsEntry("implementationSource", source(geocoder.getClass()))
                  .doesNotContainKey("proxy");

              // The identity configuration is @Lazy: declared lazy, observed when the registry
              // asked for it.
              assertThat(only(DEFINITION, NOMINATIM_INTEGRATION))
                  .containsEntry("capabilities", "INTEGRATION_IDENTITY(Integration)")
                  .containsEntry("lazy", "true")
                  .containsEntry(
                      "declaredBy", NominatimIntegrationIdentityConfiguration.class.getName());
              assertThat(only(INSTANCE, NOMINATIM_INTEGRATION))
                  .containsEntry("implementation", geocoder.integration().getClass().getName());

              assertThat(messages())
                  .contains(
                      "Integration contribution capability matches: "
                          + lines(DEFINITION).size()
                          + " bean(s) visible during bean factory post-processing");
            });
  }

  @Test
  void disabledConditionalGeocoder_isAbsentFromBothPhases() {
    geocodingContext()
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              assertThat(context.getBean(GeocoderRegistry.class).all()).isEmpty();
              assertThat(beanNames(DEFINITION)).doesNotContain(NOMINATIM_GEOCODER);
              assertThat(beanNames(INSTANCE)).doesNotContain(NOMINATIM_GEOCODER);
              assertThat(beanNames(DEFINITION)).contains(NOMINATIM_INTEGRATION);
            });
  }

  // --- Reporters alone, compared with a context without them ---

  @Test
  void lazyContributionWithoutConsumer_isDeclaredButNeverCreatedByReporting() {
    try (var context = reportedContext(LazyContribution.class)) {
      assertThat(messages()).noneMatch(message -> message.startsWith(UNRESOLVED_COUNT));
      assertThat(lazyConstructions).hasValue(0);
      assertThat(only(DEFINITION, "lazyGeocoder"))
          .containsEntry("lazy", "true")
          .containsEntry("type", LazyGeocoder.class.getName());
      assertThat(beanNames(INSTANCE)).doesNotContain("lazyGeocoder");

      context.getBean("lazyGeocoder");

      assertThat(lazyConstructions).hasValue(1);
      assertThat(only(INSTANCE, "lazyGeocoder"))
          .containsEntry("implementation", LazyGeocoder.class.getName());
    }
  }

  @Test
  void reporters_createExactlyWhatAContextWithoutThemCreates() {
    var fixtures =
        new Class<?>[] {EagerContribution.class, LazyContribution.class, UntypedFactory.class};
    List<Integer> control;
    try (var context = plainContext(fixtures)) {
      assertThat(context.isActive()).isTrue();
      control =
          List.of(
              eagerConstructions.getAndSet(0),
              lazyConstructions.getAndSet(0),
              factoryConstructions.getAndSet(0),
              productConstructions.getAndSet(0));
    }

    try (var _ = reportedContext(fixtures)) {
      assertThat(
              List.of(
                  eagerConstructions.get(),
                  lazyConstructions.get(),
                  factoryConstructions.get(),
                  productConstructions.get()))
          .isEqualTo(control);
    }
    assertThat(control.get(0)).isEqualTo(1);
    assertThat(control.get(1)).isZero();
    assertThat(control.get(3)).isZero();
  }

  @Test
  void factoryBeanOfUnknownProduct_isCountedUnassignedThenObservedOnceCreated() {
    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class, UntypedFactory.class);
      var unresolvedAbstract = new RootBeanDefinition();
      unresolvedAbstract.setAbstract(true);
      context.registerBeanDefinition("unresolvedAbstract", unresolvedAbstract);
      context.refresh();

      assertThat(beanNames(DEFINITION)).doesNotContain(UNTYPED_FACTORY);
      assertThat(
              logs.list.stream()
                  .filter(event -> event.getFormattedMessage().startsWith(UNRESOLVED_COUNT)))
          .singleElement()
          .satisfies(
              event -> {
                assertThat(event.getFormattedMessage())
                    .isEqualTo(
                        UNRESOLVED_COUNT
                            + "1 nonabstract bean definition(s) with unresolved product types");
                assertThat(event.getLevel()).isEqualTo(Level.INFO);
              });
      assertThat(
              logs.list.stream()
                  .filter(event -> event.getFormattedMessage().startsWith(UNRESOLVED_NAMES)))
          .singleElement()
          .satisfies(
              event -> {
                assertThat(event.getFormattedMessage())
                    .isEqualTo(UNRESOLVED_NAMES + "[" + UNTYPED_FACTORY + "]");
                assertThat(event.getLevel()).isEqualTo(Level.DEBUG);
              });
      assertThat(productConstructions).hasValue(0);
      assertThat(beanNames(INSTANCE)).doesNotContain(UNTYPED_FACTORY);

      var product = context.getBean(UNTYPED_FACTORY);

      assertThat(product).isInstanceOf(FactoryProductGeocoder.class);
      assertThat(only(INSTANCE, UNTYPED_FACTORY))
          .containsEntry("implementation", FactoryProductGeocoder.class.getName());
    }
  }

  @Test
  void lazyInterfaceProxy_overAnUntypedFactoryDoesNotCreateItsTargetDuringReporting() {
    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class, UntypedFactory.class);
      context.registerBean(
          "lazyProxy",
          GeocoderCapability.class,
          () -> {
            var target = new LazyInitTargetSource();
            target.setTargetBeanName(UNTYPED_FACTORY);
            target.setBeanFactory(context.getBeanFactory());
            var factory = new ProxyFactory();
            factory.setInterfaces(GeocoderCapability.class);
            factory.setTargetSource(target);
            return (GeocoderCapability) factory.getProxy();
          });
      context.refresh();
      var proxy = context.getBean("lazyProxy", GeocoderCapability.class);

      assertThat(AopUtils.isJdkDynamicProxy(proxy)).isTrue();
      assertThat(only(INSTANCE, "lazyProxy"))
          .containsEntry("implementation", proxy.getClass().getName())
          .containsEntry("implementationSource", EXPECTED_UNKNOWN)
          .containsEntry("proxy", proxy.getClass().getName());
      assertThat(productConstructions).hasValue(0);

      assertThatThrownBy(proxy::id).isInstanceOf(AssertionError.class).hasMessageContaining("id()");
      assertThat(productConstructions).hasValue(1);
    }
  }

  @Test
  void startupFailure_keepsTheInventoryAndEarlierInstancesButClaimsNoFailedInstance() {
    assertThatThrownBy(() -> reportedContext(FailingAfterEager.class).close())
        .isInstanceOf(BeanCreationException.class)
        .hasRootCauseMessage("failing geocoder");

    assertThat(beanNames(DEFINITION)).contains("eagerGeocoder", "failingGeocoder");
    assertThat(beanNames(INSTANCE)).containsExactly("eagerGeocoder");
  }

  @Test
  void interfaceProxy_reportsTheProxyTypeAndAnUnknownImplementationSource() {
    try (var context = reportedContext(ProxyingProcessor.class, EagerContribution.class)) {
      var held = context.getBean("eagerGeocoder");

      assertThat(AopUtils.isJdkDynamicProxy(held)).isTrue();
      assertThat(only(INSTANCE, "eagerGeocoder"))
          .containsEntry("implementation", held.getClass().getName())
          .containsEntry("implementationSource", EXPECTED_UNKNOWN)
          .containsEntry("proxy", held.getClass().getName());
      assertThat(AopUtils.getTargetClass(held)).isEqualTo(EagerGeocoder.class);
      assertThat(eagerConstructions).hasValue(1);
    }
  }

  @Test
  void opaqueInterfaceProxy_doesNotInitializeItsNestedProxyDuringReporting() {
    var beanFactory = new DefaultListableBeanFactory();
    var constructions = new AtomicInteger();
    var nested =
        new RootBeanDefinition(
            Integration.class,
            () -> {
              constructions.incrementAndGet();
              return (Integration) new ProxyFactory(new NativeIntegration()).getProxy();
            });
    nested.setLazyInit(true);
    beanFactory.registerBeanDefinition("nested", nested);

    var target = new LazyInitTargetSource();
    target.setTargetBeanName("nested");
    target.setBeanFactory(beanFactory);
    var factory = new ProxyFactory();
    factory.setInterfaces(Integration.class, Advised.class);
    factory.setOpaque(true);
    factory.setTargetSource(target);
    var proxy = (Integration) factory.getProxy();
    assertThat(AopUtils.isJdkDynamicProxy(proxy)).isTrue();
    assertThat(constructions).hasValue(0);

    assertThat(
            new IntegrationContributionInstanceReporter()
                .postProcessAfterInitialization(proxy, "opaque"))
        .isSameAs(proxy);

    assertThat(only(INSTANCE, "opaque"))
        .containsEntry("implementation", proxy.getClass().getName())
        .containsEntry("implementationSource", EXPECTED_UNKNOWN)
        .containsEntry("proxy", proxy.getClass().getName());
    assertThat(constructions).hasValue(0);
    assertThat(proxy.id()).isEqualTo(NativeIntegration.NATIVE_ID);
    assertThat(constructions).hasValue(1);
  }

  @Test
  void opaqueInterfaceProxyInDollarNamedPackage_reportsItsGeneratedTypeWithoutInvokingIt() {
    var invocations = new AtomicInteger();
    var proxy = ProxyNamingFixture.opaqueProxy(invocations);
    var proxyClass = proxy.getClass();
    assertThat(AopUtils.isJdkDynamicProxy(proxy)).isTrue();
    assertThat(proxyClass.getPackageName()).contains("$$");

    assertThat(
            new IntegrationContributionInstanceReporter()
                .postProcessAfterInitialization(proxy, "oddProxy"))
        .isSameAs(proxy);

    assertThat(only(INSTANCE, "oddProxy"))
        .containsEntry("implementation", proxyClass.getName())
        .containsEntry("implementationSource", EXPECTED_UNKNOWN)
        .containsEntry("proxy", proxyClass.getName());
    assertThat(invocations).hasValue(0);
    assertThat(proxy.id()).isEqualTo(NativeIntegration.NATIVE_ID);
    assertThat(invocations).hasValue(1);
  }

  @Test
  void targetlessInterfaceProxy_doesNotAttributeItsNominalTargetType() {
    var factory = new ProxyFactory();
    factory.setInterfaces(Integration.class);
    factory.setTargetSource(EmptyTargetSource.forClass(Integration.class));
    factory.addAdvice((MethodInterceptor) invocation -> NativeIntegration.NATIVE_ID);
    var proxy = (Integration) factory.getProxy();

    assertThat(
            new IntegrationContributionInstanceReporter()
                .postProcessAfterInitialization(proxy, "targetless"))
        .isSameAs(proxy);

    assertThat(only(INSTANCE, "targetless"))
        .containsEntry("implementation", proxy.getClass().getName())
        .containsEntry("implementationSource", EXPECTED_UNKNOWN);
    assertThat(proxy.id()).isEqualTo(NativeIntegration.NATIVE_ID);
  }

  @Test
  void classBasedProxy_reportsTheUserClassWithoutCallingAnImplementationMethod() {
    var factory = new ProxyFactory(new EagerGeocoder());
    factory.setProxyTargetClass(true);
    var proxy = factory.getProxy();
    assertThat(AopUtils.isCglibProxy(proxy)).isTrue();

    assertThat(
            new IntegrationContributionInstanceReporter()
                .postProcessAfterInitialization(proxy, "classProxy"))
        .isSameAs(proxy);

    assertThat(only(INSTANCE, "classProxy"))
        .containsEntry("implementation", EagerGeocoder.class.getName())
        .containsEntry("implementationSource", source(EagerGeocoder.class))
        .containsEntry("proxy", proxy.getClass().getName());
  }

  @Test
  void beanWithSeveralContracts_isReportedOnceWithEach() {
    try (var _ = reportedContext(DualContribution.class)) {
      var expected = "INTEGRATION_IDENTITY(Integration),GEOCODING(GeocoderCapability)";
      assertThat(lines(DEFINITION)).hasSize(1);
      assertThat(only(DEFINITION, "dualContribution")).containsEntry("capabilities", expected);
      assertThat(lines(INSTANCE)).hasSize(1);
      assertThat(only(INSTANCE, "dualContribution")).containsEntry("capabilities", expected);
    }
  }

  @Test
  void declarationAndImplementation_fromDifferentCodeSources_areReportedSeparately() {
    try (var _ = reportedContext(ForeignImplementation.class)) {
      var declarationSource = only(DEFINITION, "nativeIntegration").get("declarationSource");
      var implementationSource = only(INSTANCE, "nativeIntegration").get("implementationSource");

      assertThat(declarationSource).isEqualTo(source(ForeignImplementation.class));
      assertThat(implementationSource).isEqualTo(source(NativeIntegration.class));
      assertThat(declarationSource).isNotEqualTo(implementationSource);
    }
  }

  enum ExternalDeclaration {
    BEAN_CLASS,
    FACTORY_METHOD,
    NAME_ONLY
  }

  @ParameterizedTest
  @EnumSource(ExternalDeclaration.class)
  void externalDollarNamedSubclass_reportsTheArchiveWithoutInitializingIt(
      ExternalDeclaration declaration, @TempDir Path temp) throws Exception {
    var archive = temp.resolve("geocoder-fixture.jar");
    var constructions = new AtomicInteger();
    var initializations = new AtomicInteger();
    var loader = externalGeocoderLoader(archive);
    try (loader;
        var context = new AnnotationConfigApplicationContext()) {
      ArchiveInitializationProbe.counters.put(loader, initializations);
      var pluginType = loader.loadClass(External$$Geocoder.class.getName());
      var pluginSource = source(pluginType);
      assertThat(pluginSource)
          .isEqualTo(archive.toUri().toURL().toExternalForm())
          .isNotEqualTo(source(NominatimGeocoderCapability.class));
      configureArchiveContextLoader(context, declaration, loader, pluginType);
      context.register(Reporters.class);
      var contribution = externalGeocoderDefinition(pluginType, declaration, constructions);
      context.registerBeanDefinition("archivedGeocoder", contribution);
      context.refresh();

      assertThat(only(DEFINITION, "archivedGeocoder"))
          .containsEntry("declaredBy", pluginType.getName())
          .containsEntry("declarationSource", pluginSource)
          .containsEntry(
              "declarationSourceBasis",
              declaration == ExternalDeclaration.NAME_ONLY ? "NAME_LOOKUP" : "RESOLVED_CLASS")
          .containsEntry("lazy", "true");
      if (declaration == ExternalDeclaration.NAME_ONLY) {
        var merged =
            (RootBeanDefinition)
                context.getBeanFactory().getMergedBeanDefinition("archivedGeocoder");
        assertThat(merged.hasBeanClass()).isFalse();
      }
      assertThat(initializations).hasValue(0);
      assertThat(constructions).hasValue(0);
      assertThat(beanNames(INSTANCE)).doesNotContain("archivedGeocoder");

      assertThat(context.getBean("archivedGeocoder")).isExactlyInstanceOf(pluginType);
      assertThat(initializations).hasValue(1);
      assertThat(constructions).hasValue(1);
      assertThat(only(INSTANCE, "archivedGeocoder"))
          .containsEntry("implementation", pluginType.getName())
          .containsEntry("implementationSource", pluginSource);
    } finally {
      ArchiveInitializationProbe.counters.remove(loader);
    }
  }

  private static void configureArchiveContextLoader(
      AnnotationConfigApplicationContext context,
      ExternalDeclaration declaration,
      ClassLoader loader,
      Class<?> pluginType)
      throws ClassNotFoundException {
    if (declaration == ExternalDeclaration.NAME_ONLY) {
      context.setClassLoader(loader);
    } else {
      assertThat(Objects.requireNonNull(context.getClassLoader()).loadClass(pluginType.getName()))
          .isSameAs(External$$Geocoder.class);
    }
  }

  private static RootBeanDefinition externalGeocoderDefinition(
      Class<?> pluginType, ExternalDeclaration declaration, AtomicInteger constructions)
      throws NoSuchMethodException {
    var method =
        declaration == ExternalDeclaration.FACTORY_METHOD
            ? pluginType.getDeclaredMethod("create")
            : null;
    var definition =
        switch (declaration) {
          case BEAN_CLASS -> new RootBeanDefinition(pluginType);
          case FACTORY_METHOD -> new RootBeanDefinition(External$$Geocoder.class);
          case NAME_ONLY -> {
            var byName = new RootBeanDefinition();
            byName.setBeanClassName(pluginType.getName());
            yield byName;
          }
        };
    definition.setLazyInit(true);
    definition.setTargetType(pluginType);
    if (method != null) {
      definition.setFactoryMethodName(method.getName());
      definition.setResolvedFactoryMethod(method);
    }
    definition.setInstanceSupplier(
        () -> {
          constructions.incrementAndGet();
          return method == null
              ? BeanUtils.instantiateClass(pluginType)
              : ReflectionUtils.invokeMethod(method, null);
        });
    return definition;
  }

  @Test
  void introspectedFactoryMetadata_preservesItsArchiveClassWithoutACachedFactoryMethod(
      @TempDir Path temp) throws Exception {
    var archive = temp.resolve("factory-fixture.jar");
    var initializations = new AtomicInteger();
    var ownerInitializations = new AtomicInteger();
    var loader = externalGeocoderLoader(archive);
    try (loader;
        var context = new AnnotationConfigApplicationContext()) {
      ArchiveInitializationProbe.counters.put(loader, initializations);
      ArchiveInitializationProbe.ownerCounters.put(loader, ownerInitializations);
      var owner = loader.loadClass(ArchiveGeocoderFactory.class.getName());
      var pluginType = loader.loadClass(External$$Geocoder.class.getName());
      assertThat(Objects.requireNonNull(context.getClassLoader()).loadClass(owner.getName()))
          .isSameAs(ArchiveGeocoderFactory.class);
      context.register(Reporters.class, owner);
      context.addBeanFactoryPostProcessor(
          beanFactory -> dropResolvedArchiveMethod(beanFactory, owner, pluginType));
      context.refresh();

      var factory = context.getBeanFactory();
      assertThat(
              ((RootBeanDefinition) factory.getMergedBeanDefinition(ARCHIVE_GEOCODER_BEAN))
                  .getResolvedFactoryMethod())
          .isNull();
      assertThat(only(DEFINITION, ARCHIVE_GEOCODER_BEAN))
          .containsEntry("declaredBy", owner.getName())
          .containsEntry("declarationSource", source(owner))
          .containsEntry("declarationSourceBasis", "RESOLVED_CLASS")
          .containsEntry("lazy", "true");
      assertThat(initializations).hasValue(0);
      assertThat(ownerInitializations).hasValue(0);
      assertThat(beanNames(INSTANCE)).doesNotContain(ARCHIVE_GEOCODER_BEAN);

      assertThat(context.getBean(ARCHIVE_GEOCODER_BEAN)).isExactlyInstanceOf(pluginType);
      assertThat(initializations).hasValue(1);
      assertThat(ownerInitializations).hasValue(1);
    } finally {
      ArchiveInitializationProbe.counters.remove(loader);
      ArchiveInitializationProbe.ownerCounters.remove(loader);
    }
  }

  private static void dropResolvedArchiveMethod(
      ConfigurableListableBeanFactory beanFactory, Class<?> owner, Class<?> pluginType) {
    var merged = prepareArchiveDefinition(beanFactory, pluginType, null);
    assertThat(merged.getResolvedFactoryMethod()).isNull();
    var metadata = ((AnnotatedBeanDefinition) merged).getFactoryMethodMetadata();
    assertThat(metadata)
        .isInstanceOfSatisfying(
            StandardMethodMetadata.class,
            method ->
                assertThat(method.getIntrospectedMethod().getDeclaringClass()).isSameAs(owner));
  }

  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void nameOnlyFactoryMetadata_usesTheCachedOwnerOnlyWhenItsNameMatches(
      boolean matchingOwner, @TempDir Path temp) throws Exception {
    var archive = temp.resolve("asm-factory-fixture.jar");
    try (var loader = externalGeocoderLoader(archive);
        var context = new AnnotationConfigApplicationContext()) {
      var owner = loader.loadClass(ArchiveGeocoderFactory.class.getName());
      var pluginType = loader.loadClass(External$$Geocoder.class.getName());
      assertThat(Objects.requireNonNull(context.getClassLoader()).loadClass(owner.getName()))
          .isSameAs(ArchiveGeocoderFactory.class);
      var method =
          matchingOwner
              ? owner.getDeclaredMethod(ARCHIVE_GEOCODER_BEAN)
              : pluginType.getDeclaredMethod("create");
      context.register(Reporters.class);
      registerArchiveMetadata(context, archive, owner);
      context.addBeanFactoryPostProcessor(
          beanFactory ->
              prepareAndAssertNameOnlyArchiveDefinition(beanFactory, owner, pluginType, method));
      context.refresh();

      assertThat(only(DEFINITION, ARCHIVE_GEOCODER_BEAN))
          .containsEntry("declaredBy", owner.getName())
          .containsEntry(
              "declarationSource", source(matchingOwner ? owner : ArchiveGeocoderFactory.class))
          .containsEntry("declarationSourceBasis", matchingOwner ? "RESOLVED_CLASS" : "NAME_LOOKUP")
          .containsEntry("lazy", "true");
      assertThat(beanNames(INSTANCE)).doesNotContain(ARCHIVE_GEOCODER_BEAN);
    }
  }

  @Test
  void nameOnlyFactoryMetadata_resolvesAnUncachedOwnerWithoutInitializingIt(@TempDir Path temp)
      throws Exception {
    var archive = temp.resolve("asm-fallback-fixture.jar");
    var initializations = new AtomicInteger();
    var ownerInitializations = new AtomicInteger();
    var loader = externalGeocoderLoader(archive);
    try (loader;
        var context = new AnnotationConfigApplicationContext()) {
      ArchiveInitializationProbe.counters.put(loader, initializations);
      ArchiveInitializationProbe.ownerCounters.put(loader, ownerInitializations);
      context.setClassLoader(loader);
      var owner = loader.loadClass(ArchiveGeocoderFactory.class.getName());
      var pluginType = loader.loadClass(External$$Geocoder.class.getName());
      assertThat(source(owner)).isNotEqualTo(source(ArchiveGeocoderFactory.class));
      context.register(Reporters.class);
      registerArchiveMetadata(context, archive, owner);
      context.addBeanFactoryPostProcessor(
          beanFactory ->
              prepareAndAssertNameOnlyArchiveDefinition(beanFactory, owner, pluginType, null));
      context.refresh();

      var factory = context.getBeanFactory();
      assertThat(
              ((RootBeanDefinition) factory.getMergedBeanDefinition(ARCHIVE_GEOCODER_BEAN))
                  .getResolvedFactoryMethod())
          .isNull();
      assertThat(only(DEFINITION, ARCHIVE_GEOCODER_BEAN))
          .containsEntry("declaredBy", owner.getName())
          .containsEntry("declarationSource", source(owner))
          .containsEntry("declarationSourceBasis", "NAME_LOOKUP")
          .containsEntry("lazy", "true");
      assertThat(ownerInitializations).hasValue(0);
      assertThat(initializations).hasValue(0);
      assertThat(beanNames(INSTANCE)).doesNotContain(ARCHIVE_GEOCODER_BEAN);

      assertThat(context.getBean(ARCHIVE_GEOCODER_BEAN)).isExactlyInstanceOf(pluginType);
      assertThat(ownerInitializations).hasValue(1);
      assertThat(initializations).hasValue(1);
    } finally {
      ArchiveInitializationProbe.ownerCounters.remove(loader);
      ArchiveInitializationProbe.counters.remove(loader);
    }
  }

  private static void registerArchiveMetadata(
      AnnotationConfigApplicationContext context, Path archive, Class<?> owner) throws IOException {
    var entry = owner.getName().replace('.', '/') + ".class";
    var classFile = new UrlResource("jar:" + archive.toUri() + "!/" + entry);
    var metadata =
        new SimpleMetadataReaderFactory().getMetadataReader(classFile).getAnnotationMetadata();
    var definition = new AnnotatedGenericBeanDefinition(metadata);
    definition.setLazyInit(true);
    context.registerBeanDefinition("archiveFactory", definition);
  }

  private static void prepareAndAssertNameOnlyArchiveDefinition(
      ConfigurableListableBeanFactory beanFactory,
      Class<?> owner,
      Class<?> pluginType,
      @Nullable Method method) {
    var merged = prepareArchiveDefinition(beanFactory, pluginType, method);
    assertThat(merged.getResolvedFactoryMethod()).isEqualTo(method);
    var metadata = ((AnnotatedBeanDefinition) merged).getFactoryMethodMetadata();
    assertThat(metadata).isNotNull().isNotInstanceOf(StandardMethodMetadata.class);
    assertThat(Objects.requireNonNull(metadata).getDeclaringClassName()).isEqualTo(owner.getName());
  }

  private static RootBeanDefinition prepareArchiveDefinition(
      ConfigurableListableBeanFactory beanFactory, Class<?> pluginType, @Nullable Method method) {
    var original = (RootBeanDefinition) beanFactory.getBeanDefinition(ARCHIVE_GEOCODER_BEAN);
    original.setTargetType(pluginType);
    original.setResolvedFactoryMethod(method);
    beanFactory.clearMetadataCache();
    return (RootBeanDefinition) beanFactory.getMergedBeanDefinition(ARCHIVE_GEOCODER_BEAN);
  }

  private static URLClassLoader externalGeocoderLoader(Path archive) throws IOException {
    var fixtureTypes = List.of(External$$Geocoder.class, ArchiveGeocoderFactory.class);
    var fixtureNames = fixtureTypes.stream().map(Class::getName).toList();
    try (var jar = new JarOutputStream(Files.newOutputStream(archive))) {
      for (var fixture : fixtureTypes) {
        var classFile = fixture.getName().replace('.', '/') + ".class";
        jar.putNextEntry(new JarEntry(classFile));
        try (var bytes = Objects.requireNonNull(fixture.getResourceAsStream("/" + classFile))) {
          bytes.transferTo(jar);
        }
      }
    }
    // Let the archive loader find the fixtures while still sharing the SDK parent contracts.
    var hostOnly =
        new ClassLoader(External$$Geocoder.class.getClassLoader()) {
          @Override
          protected Class<?> loadClass(String className, boolean resolve)
              throws ClassNotFoundException {
            if (fixtureNames.contains(className)) {
              throw new ClassNotFoundException(className);
            }
            return super.loadClass(className, resolve);
          }
        };
    return new URLClassLoader(new URL[] {archive.toUri().toURL()}, hostOnly);
  }

  @Configuration(proxyBeanMethods = false)
  @Lazy
  public static class ArchiveGeocoderFactory {
    static {
      ArchiveInitializationProbe.ownerInitialized(ArchiveGeocoderFactory.class.getClassLoader());
    }

    @Bean
    @Lazy
    static External$$Geocoder annotatedArchiveGeocoder() {
      return new External$$Geocoder();
    }
  }

  public static final class ArchiveInitializationProbe {
    private static final Map<ClassLoader, AtomicInteger> counters = new ConcurrentHashMap<>();
    private static final Map<ClassLoader, AtomicInteger> ownerCounters = new ConcurrentHashMap<>();

    private ArchiveInitializationProbe() {}

    public static void initialized(ClassLoader loader) {
      increment(counters.get(loader));
    }

    public static void ownerInitialized(ClassLoader loader) {
      increment(ownerCounters.get(loader));
    }

    private static void increment(@Nullable AtomicInteger counter) {
      if (counter != null) {
        counter.incrementAndGet();
      }
    }
  }

  public static final class External$$Geocoder extends NominatimGeocoderCapability {
    static {
      ArchiveInitializationProbe.initialized(External$$Geocoder.class.getClassLoader());
    }

    public External$$Geocoder() {
      super(new NativeIntegration(), new NominatimGeocoderProperties());
    }

    public static External$$Geocoder create() {
      return new External$$Geocoder();
    }
  }

  @Test
  void codeSource_withoutALocation_isUnknownRatherThanGuessed() {
    assertThat(IntegrationContributionContracts.codeSource(String.class))
        .isEqualTo(EXPECTED_UNKNOWN);
  }

  @Test
  void resolvedDeclaration_withCodeSourceWithoutLocation_reportsUnknownUrl() throws IOException {
    var pluginType = geocoderWithCodeSource(null);
    assertThat(pluginType.getProtectionDomain().getCodeSource())
        .isNotNull()
        .extracting(CodeSource::getLocation)
        .isNull();

    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class);
      context.registerBeanDefinition("fixtureGeocoder", new RootBeanDefinition(pluginType));
      context.refresh();

      assertThat(only(DEFINITION, "fixtureGeocoder"))
          .containsEntry("declaredBy", pluginType.getName())
          .containsEntry("declarationSource", EXPECTED_UNKNOWN)
          .containsEntry("declarationSourceBasis", "RESOLVED_CLASS");
    }
  }

  @Test
  void reporters_sanitizeUnicodeLineSeparatorInCodeSourceFields() throws IOException {
    var rawSource = "file:/fixtures/geocoder\u2028plugin.jar";
    var sanitizedSource = "file:/fixtures/geocoder?plugin.jar";
    var pluginType = geocoderWithCodeSource(rawSource);
    assertThat(source(pluginType)).isEqualTo(rawSource);

    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class);
      context.registerBeanDefinition("fixtureGeocoder", new RootBeanDefinition(pluginType));
      context.refresh();

      assertThat(only(DEFINITION, "fixtureGeocoder"))
          .containsEntry("declarationSource", sanitizedSource);
      assertThat(only(INSTANCE, "fixtureGeocoder"))
          .containsEntry("implementationSource", sanitizedSource);
    }
  }

  private static Class<?> geocoderWithCodeSource(@Nullable String source) throws IOException {
    var fixture = External$$Geocoder.class;
    var classFile = "/" + fixture.getName().replace('.', '/') + ".class";
    // URL accepts raw spaces and line separators that URI would reject or percent-encode.
    @SuppressWarnings("deprecation")
    var location = source == null ? null : new URL(source);
    try (var bytes = Objects.requireNonNull(fixture.getResourceAsStream(classFile))) {
      var content = bytes.readAllBytes();
      var codeSource = new CodeSource(location, (Certificate[]) null);
      return new SecureClassLoader(fixture.getClassLoader()) {
        Class<?> defineFixture() {
          return defineClass(fixture.getName(), content, 0, content.length, codeSource);
        }
      }.defineFixture();
    }
  }

  @Test
  void reporters_quoteAmbiguousBeanNamesAndSourceFields() throws IOException {
    var beanName = "regional geocoder proxy=\"spoofed\"\\path";
    var rawSource = "file:/fixtures/geocoder provider.jar";
    var pluginType = geocoderWithCodeSource(rawSource);
    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class);
      context.registerBeanDefinition(beanName, new RootBeanDefinition(pluginType));
      context.refresh();

      assertThat(context.getBean(beanName)).isExactlyInstanceOf(pluginType);
      assertThat(only(DEFINITION, beanName))
          .containsEntry("declarationSource", rawSource)
          .containsEntry("declarationSourceBasis", "RESOLVED_CLASS")
          .doesNotContainKey("proxy");
      assertThat(only(INSTANCE, beanName))
          .containsEntry("implementation", pluginType.getName())
          .containsEntry("implementationSource", rawSource)
          .doesNotContainKey("proxy");
    }
  }

  @Test
  void nonAnnotatedFactoryMethod_reportsTheFactoryClass() {
    try (var context = new AnnotationConfigApplicationContext()) {
      context.register(Reporters.class);
      context.registerBean(
          "geocoderFactory", PlainGeocoderFactory.class, PlainGeocoderFactory::new);
      var contribution = new RootBeanDefinition();
      contribution.setFactoryBeanName("geocoderFactory");
      contribution.setFactoryMethodName("create");
      context.registerBeanDefinition("factoryGeocoder", contribution);
      context.refresh();

      assertThat(only(DEFINITION, "factoryGeocoder"))
          .containsEntry("declaredBy", PlainGeocoderFactory.class.getName())
          .containsEntry("declarationSource", source(PlainGeocoderFactory.class));
      assertThat(only(INSTANCE, "factoryGeocoder"))
          .containsEntry("implementation", EagerGeocoder.class.getName());
    }
  }

  // --- Contexts and log reading ---

  private static ApplicationContextRunner geocodingContext() {
    return new ApplicationContextRunner(
            () -> {
              var context = new AnnotationConfigApplicationContext();
              context.setBeanNameGenerator(
                  FrameworkCompatibleConfigurationBeanNameGenerator.INSTANCE);
              return context;
            })
        .withUserConfiguration(GeocodingEnabled.class, GeocoderRegistryConfiguration.class);
  }

  private static AnnotationConfigApplicationContext reportedContext(Class<?>... fixtures) {
    var classes = new Class<?>[fixtures.length + 1];
    classes[0] = Reporters.class;
    System.arraycopy(fixtures, 0, classes, 1, fixtures.length);
    return plainContext(classes);
  }

  private static AnnotationConfigApplicationContext plainContext(Class<?>... classes) {
    return new AnnotationConfigApplicationContext(classes);
  }

  private List<String> messages() {
    return logs.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
  }

  private List<Map<String, String>> lines(String prefix) {
    return messages().stream()
        .filter(message -> message.startsWith(prefix))
        .map(IntegrationContributionReportIT::fields)
        .toList();
  }

  private List<String> beanNames(String prefix) {
    return lines(prefix).stream().map(fields -> fields.get("bean")).toList();
  }

  private Map<String, String> only(String prefix, String beanName) {
    var matching =
        lines(prefix).stream().filter(fields -> beanName.equals(fields.get("bean"))).toList();
    assertThat(matching).as(prefix + beanName).hasSize(1);
    return matching.getFirst();
  }

  private static Map<String, String> fields(String message) {
    var fields = new LinkedHashMap<String, String>();
    var match = REPORT_FIELD.matcher(message);
    while (match.find()) {
      var quoted = match.group("quoted");
      var value =
          quoted == null
              ? match.group("bare")
              : REPORT_FIELD_ESCAPE.matcher(quoted).replaceAll("$1");
      fields.put(match.group("key"), value);
    }
    return fields;
  }

  private static String source(Class<?> type) {
    return type.getProtectionDomain().getCodeSource().getLocation().toString();
  }

  // --- Fixtures ---

  @Configuration(proxyBeanMethods = false)
  @EnableIntegrationCapabilities(
      supported = GEOCODING,
      rejected = {
        CONNECTION_SCHEMA,
        INGRESS_MAPPING,
        EGRESS_MAPPING,
        CONNECTION_BEHAVIOR,
        CONNECTION_INPUT,
        CONNECTION_MAPPING,
        CONNECTION_SETTINGS,
        CONNECTION_EXTENSION
      })
  static class GeocodingEnabled {}

  @Configuration(proxyBeanMethods = false)
  static class Reporters {

    @Bean
    static IntegrationContributionDefinitionReporter definitionReporter() {
      return new IntegrationContributionDefinitionReporter();
    }

    @Bean
    static IntegrationContributionInstanceReporter instanceReporter() {
      return new IntegrationContributionInstanceReporter();
    }
  }

  /** A geocoder whose every method fails, so any call made while reporting fails the context. */
  abstract static class UncallableGeocoder implements GeocoderCapability {

    @Override
    public Integration integration() {
      throw new AssertionError("reporting must not call integration()");
    }

    @Override
    public UUID id() {
      throw new AssertionError("reporting must not call id()");
    }

    @Override
    public GeocoderDescriptor descriptor() {
      throw new AssertionError("reporting must not call descriptor()");
    }
  }

  static class EagerGeocoder extends UncallableGeocoder {
    EagerGeocoder() {
      eagerConstructions.incrementAndGet();
    }
  }

  static final class LazyGeocoder extends UncallableGeocoder {
    LazyGeocoder() {
      lazyConstructions.incrementAndGet();
    }
  }

  static final class FactoryProductGeocoder extends UncallableGeocoder {
    FactoryProductGeocoder() {
      productConstructions.incrementAndGet();
    }
  }

  static final class DualContributionImplementation extends UncallableGeocoder
      implements Integration {

    @Override
    public String name() {
      throw new AssertionError("reporting must not call name()");
    }

    @Override
    public String description() {
      throw new AssertionError("reporting must not call description()");
    }
  }

  static final class PlainGeocoderFactory {
    GeocoderCapability create() {
      return new EagerGeocoder();
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class EagerContribution {

    @Bean
    GeocoderCapability eagerGeocoder() {
      return new EagerGeocoder();
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class LazyContribution {

    @Bean
    @Lazy
    LazyGeocoder lazyGeocoder() {
      return new LazyGeocoder();
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class UntypedFactory {

    @Bean
    @SuppressWarnings("rawtypes")
    FactoryBean untypedGeocoderFactory() {
      factoryConstructions.incrementAndGet();
      return new FactoryBean<Object>() {
        @Override
        public Object getObject() {
          return new FactoryProductGeocoder();
        }

        @Override
        public Class<?> getObjectType() {
          // Unknown until created, like a factory whose product depends on configuration.
          return null;
        }
      };
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class FailingAfterEager {

    @Bean
    GeocoderCapability eagerGeocoder() {
      return new EagerGeocoder();
    }

    @Bean
    @DependsOn("eagerGeocoder")
    GeocoderCapability failingGeocoder() {
      throw new IllegalStateException("failing geocoder");
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class DualContribution {

    @Bean
    DualContributionImplementation dualContribution() {
      return new DualContributionImplementation();
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class ForeignImplementation {

    @Bean
    Integration nativeIntegration() {
      return new NativeIntegration();
    }
  }

  /** An ordered processor that proxies geocoders, as an auto-proxy creator would. */
  @Configuration(proxyBeanMethods = false)
  static class ProxyingProcessor {

    // Typed as the concrete class: Spring orders post processors by the type it can see before
    // creating them, as it does for an auto-proxy creator's own definition.
    @Bean
    static OrderedProxyingProcessor geocoderProxyingProcessor() {
      return new OrderedProxyingProcessor();
    }
  }

  static final class OrderedProxyingProcessor implements BeanPostProcessor, Ordered {

    @Override
    public Object postProcessAfterInitialization(@NonNull Object bean, @NonNull String beanName) {
      if (!(bean instanceof GeocoderCapability)) {
        return bean;
      }
      var factory = new ProxyFactory(bean);
      factory.addInterface(GeocoderCapability.class);
      return factory.getProxy();
    }

    @Override
    public int getOrder() {
      return Ordered.LOWEST_PRECEDENCE;
    }
  }
}
