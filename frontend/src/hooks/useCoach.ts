/**
 * Nutrition coach conversation.
 *
 * Shared by the dashboard tab and the floating widget, which each carried their
 * own duplicated copy of a hardcoded if/else "AI". Replies now come from the
 * backend, which uses an LLM when available and rule-based answers otherwise.
 */
import { useCallback, useState } from 'react';

import { api } from '../api/client';
import type { ApiMeal } from '../api/types';
import { useToast } from './useToast';

export interface ChatMessage {
  sender: 'user' | 'coach';
  text: string;
  loggedCount?: number;
}

const GREETING: ChatMessage = {
  sender: 'coach',
  text: 'Hi! I am your nutrition coach. Ask me about your targets, or tell me what you ate (e.g. "I had 2 boiled eggs for breakfast") and I will log it to your dashboard.',
};

export interface Coach {
  messages: ChatMessage[];
  pending: boolean;
  send: (message: string) => Promise<void>;
}

interface UseCoachOptions {
  selectedDate?: string;
  onMealsLogged?: (meals: ApiMeal[]) => void | Promise<void>;
}

export function useCoach(options: UseCoachOptions = {}): Coach {
  const { selectedDate, onMealsLogged } = options;
  const { showToast } = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [pending, setPending] = useState(false);

  const send = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed || pending) return;

      setMessages((previous) => [...previous, { sender: 'user', text: trimmed }]);
      setPending(true);

      try {
        const response = await api.chat(trimmed, selectedDate);
        const logged = response.logged_meals ?? [];
        setMessages((previous) => [
          ...previous,
          {
            sender: 'coach',
            text: response.reply,
            loggedCount: logged.length > 0 ? logged.length : undefined,
          },
        ]);
        if (logged.length > 0) {
          showToast(
            `Coach logged ${logged.length} meal${logged.length === 1 ? '' : 's'} to your dashboard`,
            'success',
          );
          await onMealsLogged?.(logged);
        }
      } catch (error) {
        setMessages((previous) => [
          ...previous,
          {
            sender: 'coach',
            text:
              error instanceof Error
                ? `Sorry, I could not answer that: ${error.message}`
                : 'Sorry, I could not answer that right now.',
          },
        ]);
      } finally {
        setPending(false);
      }
    },
    [pending, selectedDate, onMealsLogged, showToast],
  );

  return { messages, pending, send };
}
