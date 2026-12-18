DROP POLICY IF EXISTS "Admin can update leads" ON public.leads;
CREATE POLICY "Admin can update leads" ON public.leads
FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());