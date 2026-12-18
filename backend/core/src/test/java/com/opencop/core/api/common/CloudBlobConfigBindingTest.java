// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.azure.storage.blob.BlobContainerClient;
import com.azure.storage.blob.BlobServiceClient;
import com.opencop.core.sdk.model.media.MediaDelivery;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.gateway.blob.BlobConfig;
import com.opencop.core.sdk.technical.gateway.blob.azure.AzureBlobStorageClient;
import com.opencop.core.sdk.technical.gateway.blob.azure.AzureClientSpringConfig;
import com.opencop.core.sdk.technical.gateway.blob.azure.AzureProperties;
import com.opencop.core.sdk.technical.gateway.media.azure.AzureBlobMediaStore;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;

class CloudBlobConfigBindingTest {

  private static final String ACCOUNT_KEY =
      "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";
  private static final String INTERNAL_ENDPOINT = "http://azurite:10000/devstoreaccount1";
  private static final String PUBLIC_ENDPOINT = "http://localhost:10000/devstoreaccount1";
  private static final String BLOB_PATH = "media/2026/11/05/icon.png";
  private static final String BLOB_URL_PATH = "/opencop-common/" + BLOB_PATH;
  private static final String SAS = "sv=2026-06-06&sp=r&sig=signed";

  private final ApplicationContextRunner contextRunner =
      new ApplicationContextRunner()
          .withInitializer(
              context -> {
                try {
                  var resource = new ClassPathResource("application.yml");
                  var loader = new YamlPropertySourceLoader();
                  for (var propertySource : loader.load("core-application", resource)) {
                    context.getEnvironment().getPropertySources().addLast(propertySource);
                  }
                } catch (IOException e) {
                  throw new UncheckedIOException(e);
                }
              })
          .withUserConfiguration(BlobConfig.class, TestAzureClientSpringConfig.class)
          .withPropertyValues(
              "opencop.cloud.provider=azure",
              "cloud.blob.container-name=opencop-blob",
              "cloud.blob.account-name=devstoreaccount1",
              "cloud.blob.account-key=" + ACCOUNT_KEY,
              "cloud.blob.endpoint=" + INTERNAL_ENDPOINT);

  @Test
  void cloudBlobPublicEndpoint_bindsIntoAzureBeans() {
    contextRunner
        .withPropertyValues("cloud.blob.public-endpoint=" + PUBLIC_ENDPOINT)
        .run(
            context -> {
              assertThat(context).hasNotFailed();

              var properties = context.getBean(AzureProperties.class);
              assertThat(properties.getEndpoint()).isEqualTo(INTERNAL_ENDPOINT);
              assertThat(properties.getPublicEndpoint()).isEqualTo(PUBLIC_ENDPOINT);

              var blobClient = context.getBean(BlobClient.class);
              assertThat(blobClient).isInstanceOf(AzureBlobStorageClient.class);

              assertThat(blobClient.readLink(BLOB_PATH, "icon.png", Duration.ofMinutes(5)))
                  .hasToString(PUBLIC_ENDPOINT + BLOB_URL_PATH + "?" + SAS);

              var mediaStore = context.getBean(MediaStore.class);
              assertThat(mediaStore).isInstanceOf(AzureBlobMediaStore.class);
              assertThat(mediaStore.resolve(BLOB_PATH, new MediaDelivery(false, null, false, null)))
                  .isEqualTo(PUBLIC_ENDPOINT + BLOB_URL_PATH + "?" + SAS);
            });
  }

  @Test
  void cloudBlobPublicEndpoint_whenMissing_defaultsBlankWithoutBlockingAzureBeans() {
    contextRunner.run(
        context -> {
          assertThat(context).hasNotFailed();

          var properties = context.getBean(AzureProperties.class);
          assertThat(properties.getEndpoint()).isEqualTo(INTERNAL_ENDPOINT);
          assertThat(properties.getPublicEndpoint()).isEmpty();

          var blobClient = context.getBean(BlobClient.class);
          assertThat(blobClient).isInstanceOf(AzureBlobStorageClient.class);

          var mediaStore = context.getBean(MediaStore.class);
          assertThat(mediaStore).isInstanceOf(AzureBlobMediaStore.class);
          assertThat(mediaStore.resolve(BLOB_PATH, new MediaDelivery(false, null, false, null)))
              .isEqualTo(INTERNAL_ENDPOINT + BLOB_URL_PATH + "?" + SAS);
        });
  }

  @TestConfiguration(proxyBeanMethods = false)
  @EnableConfigurationProperties(AzureProperties.class)
  static class TestAzureClientSpringConfig extends AzureClientSpringConfig {

    @Bean
    @Override
    public BlobServiceClient blobServiceClient(AzureProperties azureProperties) {
      var blobServiceClient = mock(BlobServiceClient.class);
      var containerClient = mock(BlobContainerClient.class);
      var blob = mock(com.azure.storage.blob.BlobClient.class);
      when(blobServiceClient.getBlobContainerClient(anyString())).thenReturn(containerClient);
      when(containerClient.getBlobClient(anyString())).thenReturn(blob);
      when(blob.getBlobUrl()).thenReturn(INTERNAL_ENDPOINT + BLOB_URL_PATH);
      when(blob.generateSas(any())).thenReturn(SAS);
      return blobServiceClient;
    }
  }
}
