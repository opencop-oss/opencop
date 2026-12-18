// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class TaskDispatchUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000011");
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");
  private static final Payload PAYLOAD = new Payload("file-1", 1);

  private final ConnectionTaskDispatcher dispatcher = mock(ConnectionTaskDispatcher.class);
  private final TaskDispatchUsecase usecase = new TaskDispatchUsecase(dispatcher);

  @Test
  void aTaskIsDispatchedForTheConnectionAndItsIntegration() throws Exception {
    when(dispatcher.dispatch(any(), any(), any())).thenReturn(ConnectionTaskDispatch.DISPATCHED);

    usecase.of(SOURCE_ID, INTEGRATION_ID).dispatch(FETCH_FILE, PAYLOAD);

    verify(dispatcher)
        .dispatch(SOURCE_ID, INTEGRATION_ID, ConnectionTaskRequest.of(FETCH_FILE, PAYLOAD));
  }

  /** As the host refuses every write to a connection deleted or moved meanwhile. */
  @Test
  void aDispatchTheHostRefusesThrowsItsRefusal() {
    when(dispatcher.dispatch(any(), any(), any()))
        .thenReturn(new ConnectionTaskDispatch.Refused(ConnectionRefusal.REBOUND));
    var tasks = usecase.of(SOURCE_ID, INTEGRATION_ID);

    assertThatThrownBy(() -> tasks.dispatch(FETCH_FILE, PAYLOAD))
        .isInstanceOfSatisfying(
            ConnectionRefusedException.class,
            refused -> assertThat(refused.reason()).isEqualTo(ConnectionRefusal.REBOUND));
  }
}
