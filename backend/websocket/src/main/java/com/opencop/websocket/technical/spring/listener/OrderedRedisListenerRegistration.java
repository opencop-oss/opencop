// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.listener;

import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.listener.Topic;

/**
 * A listener whose channel's messages must reach it one at a time, in the order they arrive. It is
 * called on the subscription's own thread, which serves every ordered channel, so it only hands
 * each message on. A {@link RedisListenerRegistration}'s messages may each run on a thread of their
 * own.
 */
public record OrderedRedisListenerRegistration(MessageListener listener, Topic topic) {}
