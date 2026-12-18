// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import com.opencop.core.api.general.business.policy.media.StreamTransportPolicy;
import com.opencop.core.api.general.business.usecase.media.DeleteMediaUsecase;
import com.opencop.core.api.general.business.usecase.media.DirectMediaUploadUsecase;
import com.opencop.core.api.general.business.usecase.media.ListMediaUsecase;
import com.opencop.core.api.general.business.usecase.media.RegisterMediaUrlUsecase;
import com.opencop.core.api.general.business.usecase.media.RetrieveMediaUsecase;
import com.opencop.core.api.general.business.usecase.media.ServeImportIconUsecase;
import com.opencop.core.api.general.business.usecase.media.ServeLayerMediaUsecase;
import com.opencop.core.api.general.business.usecase.media.UploadMediaUsecase;
import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.gateway.media.LayerMediaRepository;
import com.opencop.core.api.general.ports.gateway.media.MediaRepository;
import com.opencop.core.api.general.ports.usecase.media.DeleteMedia;
import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.api.general.ports.usecase.media.ListMedia;
import com.opencop.core.api.general.ports.usecase.media.RetrieveMedia;
import com.opencop.core.api.general.ports.usecase.media.ServeImportIcon;
import com.opencop.core.api.general.ports.usecase.media.ServeLayerMedia;
import com.opencop.core.api.general.ports.usecase.media.UploadMedia;
import com.opencop.core.api.general.technical.gateway.media.AbandonedUploadCleanupScheduler;
import com.opencop.core.api.general.technical.gateway.media.CachedIconImages;
import com.opencop.core.api.iam.ports.usecase.access.layer.LayerManager;
import com.opencop.core.sdk.business.model.iam.access.Layer;
import com.opencop.core.sdk.business.model.iam.access.LayerMember;
import com.opencop.core.sdk.ports.gateway.iam.LayerAccessRepository;
import com.opencop.core.sdk.ports.gateway.media.IconOwners;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.core.sdk.ports.usecase.media.RegisterMediaUrl;
import com.opencop.core.sdk.technical.gateway.media.JdbcIconOwners;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

@Configuration
public class MediaConfig {

  @Bean
  UploadMedia uploadMedia(MediaRepository mediaRepository, MediaStore mediaStore) {
    return new UploadMediaUsecase(mediaRepository, mediaStore);
  }

  @Bean
  DirectMediaUpload directMediaUpload(
      MediaRepository mediaRepository,
      MediaStore mediaStore,
      DeleteMedia deleteMedia,
      PlatformTransactionManager transactionManager,
      Clock clock) {
    return new DirectMediaUploadUsecase(
        mediaRepository, mediaStore, deleteMedia, transactionManager, clock);
  }

  @Bean
  AbandonedUploadCleanupScheduler abandonedUploadCleanupScheduler(
      DirectMediaUpload directMediaUpload,
      CoreProperties coreProperties,
      LeadershipCoordinator leadershipCoordinator) {
    return new AbandonedUploadCleanupScheduler(
        directMediaUpload, coreProperties.getAbandonedUploadCleanup(), leadershipCoordinator);
  }

  @Bean
  RetrieveMedia retrieveMedia(MediaRepository mediaRepository, MediaStore mediaStore) {
    return new RetrieveMediaUsecase(mediaRepository, mediaStore);
  }

  @Bean
  ListMedia listMedia(MediaRepository mediaRepository) {
    return new ListMediaUsecase(mediaRepository);
  }

  @Bean
  DeleteMedia deleteMedia(MediaRepository mediaRepository, MediaStore mediaStore) {
    return new DeleteMediaUsecase(mediaRepository, mediaStore);
  }

  @Bean
  IconImages iconImages(MediaRepository mediaRepository, MediaStore mediaStore) {
    return new CachedIconImages(mediaRepository, mediaStore);
  }

  @Bean
  IconOwners iconOwners(JdbcTemplate jdbcTemplate) {
    return new JdbcIconOwners(jdbcTemplate);
  }

  @Bean
  ServeImportIcon serveImportIcon(
      IconOwners iconOwners,
      LayerAccessRepository layerAccess,
      ConnectionAuthorization connectionAuthorization,
      IconImages iconImages) {
    return new ServeImportIconUsecase(iconOwners, layerAccess, connectionAuthorization, iconImages);
  }

  @Bean
  ServeLayerMedia serveLayerMedia(
      LayerManager<Layer, LayerMember> layerManager,
      LayerMediaRepository layerMediaRepository,
      RetrieveMedia retrieveMedia,
      IconImages iconImages) {
    return new ServeLayerMediaUsecase(
        layerManager, layerMediaRepository, retrieveMedia, iconImages);
  }

  @Bean
  RegisterMediaUrl registerMediaUrl(
      MediaUrlRepository mediaUrlRepository, StreamTransportPolicy streamTransportPolicy) {
    return new RegisterMediaUrlUsecase(mediaUrlRepository, streamTransportPolicy);
  }
}
