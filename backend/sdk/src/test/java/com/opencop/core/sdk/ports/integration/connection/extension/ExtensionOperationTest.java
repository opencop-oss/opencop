// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.opencop.core.sdk.business.model.integration.connection.extension.AccessLevel;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionBody;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionMethod;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionPathTemplate;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionQueryParameter;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import java.util.List;
import org.junit.jupiter.api.Test;

class ExtensionOperationTest {

  private static final String PATH = "/items/{name}";

  @Test
  void theFactoryAnOperationIsDeclaredWithIsItsAccess() {
    var reads =
        ExtensionOperation.<Object, Void, Void>read(
            ExtensionMethod.GET,
            PATH,
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> null);
    var manages =
        ExtensionOperation.<Object, Void, Void>manage(
            ExtensionMethod.PUT,
            PATH,
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> null);

    assertThat(reads.access()).isEqualTo(AccessLevel.READ);
    assertThat(manages.access()).isEqualTo(AccessLevel.MANAGE);
  }

  /** Its access would otherwise be ambiguous, and a viewer might invoke what only managers may. */
  @Test
  void aHandlerServingBothKindsOfOperationIsRefused() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                new ExtensionOperation<>(
                    ExtensionMethod.PUT,
                    ExtensionPathTemplate.parse(PATH),
                    ExtensionBody.none(),
                    ExtensionResponse.none(),
                    new BothKinds(),
                    List.of()));
  }

  /** The API document would publish the parameter twice, and say two things of it. */
  @Test
  void aQueryParameterDeclaredTwiceIsRefused() {
    var operation =
        ExtensionOperation.<Object, Void, Void>read(
            ExtensionMethod.GET,
            PATH,
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> null);

    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                operation.withQuery(
                    ExtensionQueryParameter.optional("name"),
                    ExtensionQueryParameter.required("name", "a")));
    assertThat(operation.query()).isEmpty();
  }

  private static final class BothKinds
      implements ExtensionHandler<Object, Void, Void>,
          ManagingExtensionHandler<Object, Void, Void> {

    @Override
    public Void handle(ConnectionExtensionContext<Object> context, ExtensionRequest<Void> request) {
      return null;
    }

    @Override
    public Void handle(ManagingExtensionContext<Object> context, ExtensionRequest<Void> request) {
      return null;
    }
  }
}
