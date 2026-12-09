
(() => {
    'use strict';

    // Get registration form elements
    const form = document.getElementById('registerForm');

    if (!form) {
        console.error('Registration form not found.');
        return;
    }

    const message = document.getElementById('registerMessage');
    const button = document.getElementById('registerButton');

    // Display success or error message
    function showMessage(text, type) {
        if (!message) return;

        message.textContent = text;
        message.className = 'register-message show ' + type;
    }

    // Initialize Supabase client
    function getClient() {

        console.log('Supabase library:', window.supabase);
        console.log('Supabase URL:', window.SUPABASE_URL);
        console.log(
            'Supabase Key available:',
            Boolean(window.SUPABASE_ANON_KEY)
        );

        if (!window.supabase) {
            throw new Error(
                'Supabase library failed to load. Please refresh the page.'
            );
        }

        if (
            typeof window.SUPABASE_URL !== 'string' ||
            !window.SUPABASE_URL.startsWith('https://')
        ) {
            throw new Error(
                'Supabase Project URL is missing or invalid.'
            );
        }

        if (
            typeof window.SUPABASE_ANON_KEY !== 'string' ||
            !window.SUPABASE_ANON_KEY.trim()
        ) {
            throw new Error(
                'Supabase Publishable Key is missing.'
            );
        }

        return window.supabase.createClient(
            window.SUPABASE_URL,
            window.SUPABASE_ANON_KEY
        );
    }

    // Registration form submission
    form.addEventListener('submit', async function(event) {

        event.preventDefault();

        if (button) {
            button.disabled = true;
            button.textContent = 'Creating Account...';
        }

        if (message) {
            message.className = 'register-message';
            message.textContent = '';
        }

        try {

            // Connect to Supabase
            const client = getClient();

            // Get input values
            const name = document
                .getElementById('registerName')
                .value.trim();

            const email = document
                .getElementById('registerEmail')
                .value.trim()
                .toLowerCase();

            const password = document
                .getElementById('registerPassword')
                .value;

            const confirmPassword = document
                .getElementById('confirmPassword')
                .value;

            // Validate full name
            if (!name) {
                throw new Error('Please enter your full name.');
            }

            // Validate email
            if (!email) {
                throw new Error('Please enter your email address.');
            }

            // Validate password length
            if (password.length < 8) {
                throw new Error(
                    'Password must contain at least 8 characters.'
                );
            }

            // Check password confirmation
            if (password !== confirmPassword) {
                throw new Error('Passwords do not match.');
            }

            // Create account using Supabase Authentication
            const { data, error } = await client.auth.signUp({

                email: email,
                password: password,

                options: {
                    data: {
                        full_name: name
                    }
                }

            });

            // Handle Supabase errors
            if (error) {
                throw error;
            }

            // Check registration result
            if (data.user) {

                if (data.session) {

                    showMessage(
                        'Account created successfully! You can now sign in.',
                        'success'
                    );

                } else {

                    showMessage(
                        'Registration successful! Please check your email and confirm your account before signing in.',
                        'success'
                    );

                }

                form.reset();

            } else {

                throw new Error(
                    'Account creation could not be confirmed. Please try again.'
                );

            }

        } catch (error) {

            console.error(
                'ResolveDesk registration error:',
                error
            );

            showMessage(
                error.message || 'Registration failed. Please try again.',
                'error'
            );

        } finally {

            if (button) {
                button.disabled = false;
                button.textContent = 'Create Account';
            }

        }

    });

})();
