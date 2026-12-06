import { useEffect } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ASSISTANT_HREF, askAssistant } from '../components/assistant/AssistantChat';

/**
 * /assistant, kept so old links work: the assistant is a chat on the messages page now. A question
 * in ?q= is handed over and sent there.
 */
export default function AssistantPage() {
  const [search] = useSearchParams();
  const q = search.get('q');
  useEffect(() => {
    if (q) askAssistant(q);
  }, [q]);
  return <Navigate to={ASSISTANT_HREF} replace />;
}
