
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ggshbayntiaxhjrsqsul.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdnc2hiYXludGlheGhqcnNxc3VsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk2MDg4NjgsImV4cCI6MjA4NTE4NDg2OH0.h_oQXhm0_V-gNHqRDOxZaeFxqGiac7f9PPqBTUKG_ss';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
