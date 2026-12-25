import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { getSsoToken } from '../../lib/sso';

// Navnet på den, der er logget ind. null = slår op, '' = ukendt.
export function useSsoName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.functions.invoke<{ valid: boolean; name?: string }>('ef-verify-session', { body: { token: getSsoToken() } })
      .then(({ data }) => { if (alive) setName(data?.valid && data.name ? data.name : ''); })
      .catch(() => { if (alive) setName(''); });
    return () => { alive = false; };
  }, []);
  return name;
}
