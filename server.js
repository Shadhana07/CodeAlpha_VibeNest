const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const db = new Database(path.join(__dirname, "vibenest.db"));

db.pragma("foreign_keys = ON");

// DATABASE TABLES
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL,
        bio TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (post_id) REFERENCES posts(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS followers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        follower_id INTEGER NOT NULL,
        following_id INTEGER NOT NULL,
        UNIQUE(follower_id, following_id),
        FOREIGN KEY (follower_id) REFERENCES users(id),
        FOREIGN KEY (following_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS likes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        post_id INTEGER NOT NULL,
        UNIQUE(user_id, post_id),
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (post_id) REFERENCES posts(id)
    );
`);

// MIDDLEWARE
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET ||
        "vibenest-local-development-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000
    }
}));

// LOGIN CHECK
function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({
            message: "Please login first."
        });
    }

    next();
}

// STATIC FILES
app.use(express.static(path.join(__dirname, "public")));

// HOME PAGE
app.get("/", (req, res) => {
    if (!req.session.userId) {
        return res.redirect("/login.html");
    }

    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// REGISTER
app.post("/api/register", (req, res) => {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
        return res.status(400).json({
            message: "Please fill in all fields."
        });
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanUsername || cleanUsername.length > 30) {
        return res.status(400).json({
            message: "Username must be between 1 and 30 characters."
        });
    }

    if (password.length < 6) {
        return res.status(400).json({
            message: "Password must be at least 6 characters."
        });
    }

    try {
        const hashedPassword = bcrypt.hashSync(password, 10);

        db.prepare(`
            INSERT INTO users (username, email, password)
            VALUES (?, ?, ?)
        `).run(cleanUsername, cleanEmail, hashedPassword);

        res.status(201).json({
            message: "Registration successful! Please login."
        });

    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                message: "Username or email already exists."
            });
        }

        console.error(error);

        res.status(500).json({
            message: "Registration failed."
        });
    }
});

// LOGIN
app.post("/api/login", (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            message: "Please enter email and password."
        });
    }

    const user = db.prepare(
        "SELECT * FROM users WHERE email = ?"
    ).get(email.trim().toLowerCase());

    if (!user || !bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({
            message: "Invalid email or password."
        });
    }

    req.session.regenerate((error) => {
        if (error) {
            return res.status(500).json({
                message: "Login failed."
            });
        }

        req.session.userId = user.id;

        res.json({
            message: "Login successful!",
            username: user.username
        });
    });
});

// CURRENT USER
app.get("/api/me", requireLogin, (req, res) => {
    const user = db.prepare(`
        SELECT id, username, email, bio
        FROM users
        WHERE id = ?
    `).get(req.session.userId);

    res.json(user);
});

// LOGOUT
app.post("/api/logout", requireLogin, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                message: "Logout failed."
            });
        }

        res.clearCookie("connect.sid");

        res.json({
            message: "Logged out successfully."
        });
    });
});

// CREATE POST
app.post("/api/posts", requireLogin, (req, res) => {
    const content = (req.body.content || "").trim();

    if (!content || content.length > 1000) {
        return res.status(400).json({
            message: "Post must contain 1 to 1000 characters."
        });
    }

    const result = db.prepare(`
        INSERT INTO posts (user_id, content)
        VALUES (?, ?)
    `).run(req.session.userId, content);

    res.status(201).json({
        message: "Post created successfully!",
        postId: result.lastInsertRowid
    });
});

// SHARED POST QUERY
function getPosts(userId, search = "", sort = "recent") {
    const orderBy = sort === "popular"
        ? "likes_count DESC, p.created_at DESC"
        : "p.created_at DESC";

    return db.prepare(`
        SELECT
            p.id,
            p.user_id,
            p.content,
            p.created_at,
            u.username,

            (SELECT COUNT(*)
             FROM likes
             WHERE likes.post_id = p.id) AS likes_count,

            (SELECT COUNT(*)
             FROM comments
             WHERE comments.post_id = p.id) AS comments_count,

            EXISTS(
                SELECT 1
                FROM likes
                WHERE likes.post_id = p.id
                AND likes.user_id = ?
            ) AS liked

        FROM posts p

        JOIN users u ON u.id = p.user_id

        WHERE p.content LIKE ?
        OR u.username LIKE ?

        ORDER BY ${orderBy}
    `).all(
        userId,
        `%${search}%`,
        `%${search}%`
    );
}

// HOME FEED
app.get("/api/posts", requireLogin, (req, res) => {
    try {
        res.json(getPosts(req.session.userId));
    } catch (error) {
        console.error("Home feed error:", error);

        res.status(500).json({
            message: "Unable to load posts."
        });
    }
});

// EXPLORE
app.get("/api/explore", requireLogin, (req, res) => {
    try {
        const search = (req.query.search || "").trim();

        const sort = req.query.sort === "popular"
            ? "popular"
            : "recent";

        const posts = getPosts(
            req.session.userId,
            search,
            sort
        );

        res.json(posts);

    } catch (error) {
        console.error("Explore error:", error);

        res.status(500).json({
            message: "Unable to load Explore."
        });
    }
});

// LIKE / UNLIKE
app.post("/api/posts/:id/like", requireLogin, (req, res) => {
    try {
        const postId = Number(req.params.id);

        const post = db.prepare(
            "SELECT id FROM posts WHERE id = ?"
        ).get(postId);

        if (!post) {
            return res.status(404).json({
                message: "Post not found."
            });
        }

        const existing = db.prepare(`
            SELECT id FROM likes
            WHERE user_id = ? AND post_id = ?
        `).get(req.session.userId, postId);

        if (existing) {
            db.prepare(
                "DELETE FROM likes WHERE id = ?"
            ).run(existing.id);

            return res.json({ liked: false });
        }

        db.prepare(`
            INSERT INTO likes (user_id, post_id)
            VALUES (?, ?)
        `).run(req.session.userId, postId);

        res.json({ liked: true });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Unable to update like."
        });
    }
});

// ADD COMMENT
app.post("/api/posts/:id/comments", requireLogin, (req, res) => {
    const postId = Number(req.params.id);
    const content = (req.body.content || "").trim();

    if (!content || content.length > 500) {
        return res.status(400).json({
            message: "Comment must contain 1 to 500 characters."
        });
    }

    const post = db.prepare(
        "SELECT id FROM posts WHERE id = ?"
    ).get(postId);

    if (!post) {
        return res.status(404).json({
            message: "Post not found."
        });
    }

    db.prepare(`
        INSERT INTO comments (post_id, user_id, content)
        VALUES (?, ?, ?)
    `).run(postId, req.session.userId, content);

    res.status(201).json({
        message: "Comment added!"
    });
});

// GET COMMENTS
app.get("/api/posts/:id/comments", requireLogin, (req, res) => {
    const comments = db.prepare(`
        SELECT
            comments.id,
            comments.content,
            comments.created_at,
            users.username
        FROM comments
        JOIN users ON users.id = comments.user_id
        WHERE comments.post_id = ?
        ORDER BY comments.created_at ASC
    `).all(Number(req.params.id));

    res.json(comments);
});

// PEOPLE TO FOLLOW
app.get("/api/users", requireLogin, (req, res) => {
    const users = db.prepare(`
        SELECT
            users.id,
            users.username,
            users.bio,

            EXISTS(
                SELECT 1
                FROM followers
                WHERE follower_id = ?
                AND following_id = users.id
            ) AS is_following

        FROM users
        WHERE users.id != ?
        ORDER BY users.username
    `).all(
        req.session.userId,
        req.session.userId
    );

    res.json(users);
});

// FOLLOW / UNFOLLOW
app.post("/api/users/:id/follow", requireLogin, (req, res) => {
    const targetId = Number(req.params.id);
    const currentId = req.session.userId;

    if (targetId === currentId) {
        return res.status(400).json({
            message: "You cannot follow yourself."
        });
    }

    const target = db.prepare(
        "SELECT id FROM users WHERE id = ?"
    ).get(targetId);

    if (!target) {
        return res.status(404).json({
            message: "User not found."
        });
    }

    const existing = db.prepare(`
        SELECT id FROM followers
        WHERE follower_id = ? AND following_id = ?
    `).get(currentId, targetId);

    if (existing) {
        db.prepare(
            "DELETE FROM followers WHERE id = ?"
        ).run(existing.id);

        return res.json({ following: false });
    }

    db.prepare(`
        INSERT INTO followers (follower_id, following_id)
        VALUES (?, ?)
    `).run(currentId, targetId);

    res.json({ following: true });
});

// USER PROFILE
app.get("/api/profile/:username", requireLogin, (req, res) => {
    const user = db.prepare(`
        SELECT id, username, bio, created_at
        FROM users
        WHERE username = ?
    `).get(req.params.username);

    if (!user) {
        return res.status(404).json({
            message: "User not found."
        });
    }

    const posts = db.prepare(`
        SELECT id, content, created_at
        FROM posts
        WHERE user_id = ?
        ORDER BY created_at DESC
    `).all(user.id);

    const followers = db.prepare(`
        SELECT COUNT(*) AS count
        FROM followers
        WHERE following_id = ?
    `).get(user.id).count;

    const following = db.prepare(`
        SELECT COUNT(*) AS count
        FROM followers
        WHERE follower_id = ?
    `).get(user.id).count;

    res.json({
        user,
        posts,
        followers,
        following
    });
});

// UPDATE PROFILE BIO
app.patch("/api/profile", requireLogin, (req, res) => {
    const bio = (req.body.bio || "").trim();

    if (bio.length > 200) {
        return res.status(400).json({
            message: "Bio must be 200 characters or fewer."
        });
    }

    db.prepare(`
        UPDATE users
        SET bio = ?
        WHERE id = ?
    `).run(bio, req.session.userId);

    res.json({
        message: "Profile updated successfully!"
    });
});

// SERVER TEST
app.get("/test", (req, res) => {
    res.send("VibeNest server is working!");
});

// UNKNOWN ROUTE
app.use((req, res) => {
    res.status(404).send("Route not found: " + req.method + " " + req.url);
});

// START SERVER
app.listen(PORT, () => {
    console.log(`VibeNest running at http://localhost:${PORT}`);
});