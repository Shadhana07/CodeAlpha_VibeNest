// ==================================
// VIBENEST FRONTEND
// ==================================

function showMessage(element, message) {
    if (element) element.textContent = message;
}

const postsContainer = document.getElementById("postsContainer");

let currentUsername = "";
let currentView = "home";
let exploreTimer = null;

// REGISTRATION
const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const username = document.getElementById("username").value;
        const email = document.getElementById("email").value;
        const password = document.getElementById("password").value;
        const message = document.getElementById("message");

        try {
            const response = await fetch("/api/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, email, password })
            });

            const result = await response.json();

            if (response.ok) {
                registerForm.reset();
                alert("Account created successfully! Please login.");
                window.location.href = "login.html";
            } else {
                showMessage(message, result.message);
            }
        } catch (error) {
            showMessage(message, "Something went wrong. Please try again.");
        }
    });
}

// LOGIN
const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const email = document.getElementById("email").value;
        const password = document.getElementById("password").value;
        const message = document.getElementById("message");

        try {
            const response = await fetch("/api/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            const result = await response.json();

            if (response.ok) {
                alert("Login successful! Welcome to VibeNest.");
                window.location.href = "/";
            } else {
                showMessage(message, result.message);
            }
        } catch (error) {
            showMessage(message, "Something went wrong. Please try again.");
        }
    });
}

// START HOMEPAGE
if (postsContainer) {
    startVibeNest();
}

async function startVibeNest() {
    try {
        const response = await fetch("/api/me");

        if (!response.ok) {
            window.location.href = "login.html";
            return;
        }

        const user = await response.json();
        currentUsername = user.username;

        addLogoutButton();
        setupNavigation(user.username);
        setupPostForm();
        setupExploreControls();

        await loadPosts();
        await loadSuggestions();

        const heading = document.querySelector(".top-header h2");

        if (heading) {
            heading.textContent = `Welcome, ${user.username}!`;
        }

    } catch (error) {
        postsContainer.textContent =
            "Unable to load VibeNest. Please refresh.";
    }
}

// LOGOUT
function addLogoutButton() {
    const header = document.querySelector(".top-header");

    if (!header || document.getElementById("logoutButton")) return;

    const button = document.createElement("button");
    button.id = "logoutButton";
    button.textContent = "Logout";

    button.addEventListener("click", async () => {
        try {
            const response = await fetch("/api/logout", {
                method: "POST"
            });

            if (response.ok) {
                window.location.href = "login.html";
            } else {
                alert("Unable to logout.");
            }
        } catch (error) {
            alert("Unable to logout. Please try again.");
        }
    });

    header.appendChild(button);
}

// CREATE POST
function setupPostForm() {
    const form = document.getElementById("postForm");

    if (!form) return;

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const textarea = document.getElementById("postContent");
        const content = textarea.value.trim();

        if (!content) return;

        try {
            const response = await fetch("/api/posts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content })
            });

            const result = await response.json();

            if (response.ok) {
                form.reset();
                currentView = "home";
                await loadPosts();
            } else {
                alert(result.message);
            }
        } catch (error) {
            alert("Unable to create post.");
        }
    });
}

// HOME POSTS
async function loadPosts() {
    try {
        const response = await fetch("/api/posts");

        if (!response.ok) {
            postsContainer.textContent = "Unable to load posts.";
            return;
        }

        const posts = await response.json();
        renderPosts(posts);

    } catch (error) {
        postsContainer.textContent = "Unable to load posts.";
    }
}

// EXPLORE CONTROLS
function setupExploreControls() {
    const search = document.getElementById("exploreSearch");
    const sort = document.getElementById("exploreSort");

    if (search) {
        search.addEventListener("input", () => {
            clearTimeout(exploreTimer);

            exploreTimer = setTimeout(() => {
                if (currentView === "explore") {
                    loadExplore();
                }
            }, 300);
        });
    }

    if (sort) {
        sort.addEventListener("change", () => {
            if (currentView === "explore") {
                loadExplore();
            }
        });
    }
}

// EXPLORE POSTS
async function loadExplore() {
    const search = document.getElementById("exploreSearch");
    const sort = document.getElementById("exploreSort");

    if (!search || !sort) return;

    postsContainer.textContent = "Discovering posts...";

    try {
        const response = await fetch(
            `/api/explore?search=${encodeURIComponent(search.value)}&sort=${encodeURIComponent(sort.value)}`
        );

        if (!response.ok) {
            postsContainer.textContent = "Unable to load Explore.";
            return;
        }

        const posts = await response.json();
        renderPosts(posts);

    } catch (error) {
        postsContainer.textContent = "Unable to load Explore.";
    }
}

// DISPLAY POSTS
function renderPosts(posts) {
    postsContainer.replaceChildren();

    if (!Array.isArray(posts) || posts.length === 0) {
        const empty = document.createElement("p");

        empty.className = "empty-message";

        empty.textContent = currentView === "explore"
            ? "No matching posts found. Try another search!"
            : "No posts yet. Be the first to share something!";

        postsContainer.appendChild(empty);
        return;
    }

    posts.forEach(post => {
        const card = document.createElement("article");
        card.className = "post-card";

        const author = document.createElement("h4");
        author.textContent = "👤 @" + post.username;

        const content = document.createElement("p");
        content.className = "post-content";
        content.textContent = post.content;

        const date = document.createElement("small");

        date.textContent = post.created_at
            ? new Date(post.created_at + " UTC").toLocaleString()
            : "";

        const actions = document.createElement("div");
        actions.className = "post-actions";

        // SUPPORT BOTH BACKEND FIELD FORMATS
        const likeCount = Number(
            post.like_count ?? post.likes_count ?? 0
        );

        const commentCount = Number(
            post.comment_count ?? post.comments_count ?? 0
        );

        const liked = Boolean(
            post.liked_by_me ?? post.liked ?? false
        );

        // LIKE BUTTON
        const likeButton = document.createElement("button");

        likeButton.textContent =
            `${liked ? "❤️ Liked" : "🤍 Like"} (${likeCount})`;

        likeButton.addEventListener("click", async () => {
            try {
                const response = await fetch(
                    `/api/posts/${post.id}/like`,
                    { method: "POST" }
                );

                if (response.ok) {
                    await refreshCurrentView();
                } else {
                    alert("Unable to update like.");
                }
            } catch (error) {
                alert("Something went wrong.");
            }
        });

        // COMMENT BUTTON
        const commentButton = document.createElement("button");

        commentButton.textContent =
            `💬 Comments (${commentCount})`;

        const commentsArea = document.createElement("div");
        commentsArea.className = "comments-area";
        commentsArea.hidden = true;

        commentButton.addEventListener("click", async () => {
            commentsArea.hidden = !commentsArea.hidden;

            if (!commentsArea.hidden) {
                await loadComments(post.id, commentsArea);
            }
        });

        actions.append(likeButton, commentButton);

        card.append(
            author,
            content,
            date,
            actions,
            commentsArea
        );

        postsContainer.appendChild(card);
    });
}

// REFRESH CURRENT VIEW
async function refreshCurrentView() {
    if (currentView === "explore") {
        await loadExplore();
    } else if (currentView === "profile") {
        await showProfile(currentUsername);
    } else {
        await loadPosts();
    }
}

// COMMENTS
async function loadComments(postId, container) {
    container.replaceChildren();

    try {
        const response = await fetch(
            `/api/posts/${postId}/comments`
        );

        if (!response.ok) return;

        const comments = await response.json();

        if (comments.length === 0) {
            const message = document.createElement("p");
            message.textContent = "No comments yet.";
            container.appendChild(message);
        }

        comments.forEach(comment => {
            const item = document.createElement("p");

            item.className = "comment-item";
            item.textContent =
                `@${comment.username}: ${comment.content}`;

            container.appendChild(item);
        });

        // COMMENT FORM
        const form = document.createElement("form");
        form.className = "comment-form";

        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = "Write a comment...";
        input.required = true;
        input.maxLength = 500;

        const button = document.createElement("button");
        button.type = "submit";
        button.textContent = "Comment";

        form.append(input, button);

        form.addEventListener("submit", async (event) => {
            event.preventDefault();

            const response = await fetch(
                `/api/posts/${postId}/comments`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        content: input.value.trim()
                    })
                }
            );

            if (response.ok) {
                await refreshCurrentView();
            } else {
                alert("Unable to add comment.");
            }
        });

        container.appendChild(form);

    } catch (error) {
        container.textContent = "Unable to load comments.";
    }
}

// PEOPLE TO FOLLOW
async function loadSuggestions() {
    const section = document.querySelector(".suggestions");

    if (!section) return;

    try {
        const response = await fetch("/api/users");

        if (!response.ok) return;

        const users = await response.json();

        section.replaceChildren();

        const heading = document.createElement("h3");
        heading.textContent = "People to Follow";

        section.appendChild(heading);

        if (users.length === 0) {
            const message = document.createElement("p");
            message.textContent = "No other users yet.";

            section.appendChild(message);
            return;
        }

        users.forEach(user => {
            const card = document.createElement("div");
            card.className = "suggestion-card";

            const name = document.createElement("h4");
            name.textContent = "@" + user.username;

            const button = document.createElement("button");

            button.textContent =
                user.is_following ? "Following" : "Follow";

            button.addEventListener("click", async () => {
                const response = await fetch(
                    `/api/users/${user.id}/follow`,
                    { method: "POST" }
                );

                if (response.ok) {
                    await loadSuggestions();
                }
            });

            card.append(name, button);
            section.appendChild(card);
        });

    } catch (error) {
        console.error("Suggestions error:", error);
    }
}

// NAVIGATION
function setupNavigation(username) {
    const links = document.querySelectorAll(".sidebar nav a");

    const homeLink = links[0];
    const exploreLink = links[1];
    const profileLink = links[2];

    if (!homeLink || !exploreLink || !profileLink) return;

    function setActiveLink(activeLink) {
        links.forEach(link => link.classList.remove("active"));
        activeLink.classList.add("active");
    }

    function setHeading(text) {
        const heading = document.querySelector(".top-header h2");

        if (heading) heading.textContent = text;
    }

    function showExploreTools(show) {
        const tools = document.getElementById("exploreTools");
        const createPost = document.querySelector(".create-post");

        if (tools) tools.hidden = !show;
        if (createPost) createPost.hidden = show;
    }

    homeLink.addEventListener("click", async (event) => {
        event.preventDefault();

        currentView = "home";

        setActiveLink(homeLink);
        setHeading("Home Feed");
        showExploreTools(false);

        await loadPosts();
    });

    exploreLink.addEventListener("click", async (event) => {
        event.preventDefault();

        currentView = "explore";

        setActiveLink(exploreLink);
        setHeading("Explore");
        showExploreTools(true);

        await loadExplore();
    });

    profileLink.addEventListener("click", async (event) => {
        event.preventDefault();

        currentView = "profile";

        setActiveLink(profileLink);
        setHeading("My Profile");
        showExploreTools(false);

        await showProfile(username);
    });

    setActiveLink(homeLink);
}

// PROFILE
async function showProfile(username) {
    try {
        const response = await fetch(
            `/api/profile/${encodeURIComponent(username)}`
        );

        if (!response.ok) {
            alert("Unable to load profile.");
            return;
        }

        const data = await response.json();

        postsContainer.replaceChildren();

        const profileCard = document.createElement("div");
        profileCard.className = "profile-card";

        const title = document.createElement("h3");
        title.textContent = "👤 @" + data.user.username;

        const bio = document.createElement("p");
        bio.textContent = data.user.bio || "No bio added yet.";

        const stats = document.createElement("p");
        stats.className = "profile-stats";

        stats.textContent =
            `Posts: ${data.posts.length} | Followers: ${data.followers} | Following: ${data.following}`;

        const editButton = document.createElement("button");
        editButton.textContent = "Edit Bio";

        const bioForm = document.createElement("form");
        bioForm.hidden = true;

        const bioInput = document.createElement("input");
        bioInput.type = "text";
        bioInput.maxLength = 200;
        bioInput.value = data.user.bio || "";
        bioInput.placeholder = "Write a short bio...";

        const saveButton = document.createElement("button");
        saveButton.type = "submit";
        saveButton.textContent = "Save Bio";

        bioForm.append(bioInput, saveButton);

        editButton.addEventListener("click", () => {
            bioForm.hidden = !bioForm.hidden;
        });

        bioForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            const response = await fetch("/api/profile", {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    bio: bioInput.value
                })
            });

            if (response.ok) {
                await showProfile(username);
            } else {
                alert("Unable to update bio.");
            }
        });

        profileCard.append(
            title,
            bio,
            stats,
            editButton,
            bioForm
        );

        postsContainer.appendChild(profileCard);

        const heading = document.createElement("h3");
        heading.className = "profile-post-heading";
        heading.textContent = "My Posts";

        postsContainer.appendChild(heading);

        if (data.posts.length === 0) {
            const empty = document.createElement("p");

            empty.className = "empty-message";
            empty.textContent = "You haven't shared any posts yet.";

            postsContainer.appendChild(empty);
        }

        data.posts.forEach(post => {
            const item = document.createElement("article");

            item.className = "post-card";
            item.textContent = post.content;

            postsContainer.appendChild(item);
        });

    } catch (error) {
        alert("Something went wrong while loading your profile.");
    }
}