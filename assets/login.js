
(() => {
  'use strict';

  const form = document.getElementById('roleLoginForm');

  if (!form) return;

  const message = document.getElementById('loginError');
  const button = document.getElementById('loginButton');

  function showError(text) {
    message.textContent = text;
    message.className = 'auth-message show error';
  }

  function showInfo(text) {
    message.textContent = text;
    message.className = 'auth-message show';
  }

  function getSupabaseClient() {
    if (!window.supabase) {
      throw new Error('Supabase library could not load. Refresh the page.');
    }

    if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
      throw new Error('Supabase configuration is missing.');
    }

    return window.supabase.createClient(
      window.SUPABASE_URL,
      window.SUPABASE_ANON_KEY
    );
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    message.className = 'auth-message';
    button.disabled = true;
    button.textContent = 'Signing in...';

    let client;

    try {
      client = getSupabaseClient();

      const email = document
        .getElementById('email')
        .value.trim().toLowerCase();

      const password = document
        .getElementById('password')
        .value;

      const selectedRole = document
        .getElementById('role')
        .value.toLowerCase();

      if (!email || !password) {
        throw new Error('Enter your email and password.');
      }

      // Authenticate with Supabase
      const { data: authData, error: authError } =
        await client.auth.signInWithPassword({
          email,
          password
        });

      if (authError) throw authError;

      // Fetch the authenticated user's profile
      const { data: profile, error: profileError } =
        await client
          .from('profiles')
          .select('id, full_name, email, role')
          .eq('id', authData.user.id)
          .single();

      if (profileError || !profile) {
        await client.auth.signOut();

        throw new Error(
          'Your profile was not found. Please contact the administrator.'
        );
      }

      const actualRole = String(profile.role || '').toLowerCase();

      // Verify selected role
      if (actualRole !== selectedRole) {
        await client.auth.signOut();

        throw new Error(
          'Your registered role is ' + actualRole +
          '. Please select the correct role.'
        );
      }

      const roleLabels = {
        admin: 'Administrator',
        manager: 'Department Manager',
        staff: 'Support Staff',
        user: 'User'
      };

      // Save session for the existing dashboard
      const session = {
        id: authData.user.id,
        email: authData.user.email,
        name: actualRole === 'admin'
          ? 'Admin'
          : (profile.full_name || email.split('@')[0]),
        role: actualRole,
        label: roleLabels[actualRole]
      };

      sessionStorage.setItem(
        'rd_demo_session',
        JSON.stringify(session)
      );

      showInfo('Login successful. Opening your workspace...');

      // Existing project dashboard
      window.location.replace('dashboard.html');

    } catch (error) {
      console.error('ResolveDesk login error:', error);

      showError(
        error.message || 'Login failed. Please try again.'
      );

      button.disabled = false;
      button.textContent = 'Continue to workspace →';
    }
  });

})();
