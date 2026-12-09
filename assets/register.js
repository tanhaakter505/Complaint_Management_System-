
(() => {
    'use strict';

    const form = document.getElementById('registerForm');

    if (!form) return;

    const message = document.getElementById('registerMessage');
    const button = document.getElementById('registerButton');

    function showMessage(text, type) {
        message.textContent = text;
        message.className = 'register-message show ' + type;
    }

    function getClient() {
        if (!window.supabase) {
            throw new Error('Supabase library failed to load.');
        }

        if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
            throw new Error('Supabase configuration is missing.');
        }

        return window.supabase.createClient(
            window.SUPABASE_URL,
            window.SUPABASE_ANON_KEY
        );
    }

    form.addEventListener('submit', async function(event) {

        event.preventDefault();

        message.className = 'register-message';
        button.disabled = true;
        button.textContent = 'Creating account...';

        try {

            const client = getClient();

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

            if (!name) {
                throw new Error('Please enter your full name.');
            }

            if (password.length < 8) {
                throw new Error('Password must contain at least 8 characters.');
            }

            if (password !== confirmPassword) {
                throw new Error('Passwords do not match.');
            }

            const { data, error } = await client.auth.signUp({
                email: email,
                password: password,

                options: {
                    data: {
                        full_name: name
                    }
                }
            });

            if (error) {
                throw error;
            }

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

        } catch (error) {

            console.error('ResolveDesk registration error:', error);

            showMessage(
                error.message || 'Registration failed. Please try again.',
                'error'
            );

        } finally {

            button.disabled = false;
            button.textContent = 'Create Account';

        }

    });

})();
