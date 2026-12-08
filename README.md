<!-- Animated Typing Header -->
<div align="center">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=28&duration=3000&pause=1000&color=38BDF8&center=true&vCenter=true&width=850&lines=CodeAlpha+Full+Stack+Development+Internship;4+End-to-End+Production+Web+Applications;E-Commerce+%7C+Social+Media+%7C+PM+Tool+%7C+Real-Time+RTC" alt="Typing SVG" />
</div>

<p align="center">
  <img src="https://img.shields.io/badge/Internship-CodeAlpha-0EA5E9?style=for-the-badge&logo=rocket&logoColor=white" alt="CodeAlpha" />
  <img src="https://img.shields.io/badge/Domain-Full_Stack_Development-6366F1?style=for-the-badge&logo=codeforces&logoColor=white" alt="Full Stack" />
  <img src="https://img.shields.io/badge/Status-Completed-10B981?style=for-the-badge&logo=checkmarx&logoColor=white" alt="Status" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white" />
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" />
  <img src="https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/Django-092E20?style=flat-square&logo=django&logoColor=white" />
  <img src="https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/Express.js-000000?style=flat-square&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/WebRTC-333333?style=flat-square&logo=webrtc&logoColor=white" />
  <img src="https://img.shields.io/badge/Socket.io-010101?style=flat-square&logo=socketdotio&logoColor=white" />
</p>

<img src="https://user-images.githubusercontent.com/73097560/115834477-dbab4500-a447-11eb-908a-139a6edaec5c.gif" width="100%">

##  Internship Overview

This repository contains the complete source code and documentation for all four full-stack web applications developed as part of the **CodeAlpha Full Stack Development Internship (M1)**. Each project demonstrates end-to-end software engineering—spanning responsive frontend interfaces, RESTful API design, authentication, database modeling, and real-time bidirectional communication.

---

##  Projects Covered

| Task | Project Name | Core Focus | Key Technologies |
| :--- | :--- | :--- | :--- |
| **Task 1** | **Simple E-Commerce Store** | Retail storefront, cart state, & checkout workflow | HTML, CSS, JS, Django / Express.js, SQL/NoSQL |
| **Task 2** | **Social Media Platform** | User networking, media feeds, & social graph | HTML, CSS, JS, Django / Express.js, Database |
| **Task 3** | **Project Management Tool** | Kanban task boards, collaboration, & live updates | Full-Stack Auth, REST APIs, WebSockets |
| **Task 4** | **Real-Time Communication App** | Multi-user video calls, screen share, & whiteboard | WebRTC, Socket.io / Firebase, Encrypted Auth |

---

##  Detailed Project Breakdown

<details open>
<summary><b> Task 1: Simple E-Commerce Store</b></summary>
<br>
A full-featured online shopping platform allowing users to browse products, manage cart items, and complete orders securely.

* **Product Catalog & Details:** Dynamic product listings with dedicated detail pages showing pricing, descriptions, and stock availability.
* **Shopping Cart Engine:** Add, update quantities, and remove items with real-time subtotal calculation.
* **Authentication & Security:** Secure user registration, login, and session/token management.
* **Order Processing & Database:** Relational/document schemas storing user profiles, product inventory, and historical order records.
</details>

<details open>
<summary><b> Task 2: Social Media Platform</b></summary>
<br>
An interactive micro-blogging and social networking application built for real-time community engagement.

* **User Profiles:** Customizable user profiles displaying bios, avatars, post history, and follower/following counts.
* **Posts & Nested Comments:** Full CRUD capabilities for creating posts and engaging through threaded comments.
* **Like & Follow System:** Dynamic many-to-many relationships enabling users to follow peers and like content asynchronously.
* **Persistent Storage:** Normalized database architecture managing users, posts, comments, likes, and follower mappings.
</details>

<details open>
<summary><b> Task 3: Project Management Tool</b></summary>
<br>
A collaborative workspace inspired by Trello and Asana designed to streamline team workflows and task tracking.

* **Workspaces & Boards:** Create group projects, invite members, and organize deliverables across visual project boards.
* **Task Cards & Assignments:** Create, update, prioritize, and assign task cards to specific team members.
* **In-Task Communication:** Built-in comment threads inside task cards for contextual team discussions.
* **Real-Time Sync (Bonus):** Integrated WebSockets to push live board updates and instant notifications without page reloads.
</details>

<details open>
<summary><b> Task 4: Real-Time Communication & Collaboration App</b></summary>
<br>
A low-latency video conferencing and visual collaboration suite engineered for remote teams.

* **Multi-User Video Calling:** Peer-to-peer audio and video streaming powered by **WebRTC**.
* **Screen & File Sharing:** Real-time display capture for presentations alongside instant in-room file transfers.
* **Interactive Whiteboard:** Shared HTML5 Canvas whiteboard enabling multi-user drawing, sketching, and annotations.
* **Security & Signaling:** Encrypted data transmission paired with **Socket.io / Firebase** signaling and authenticated room access.
</details>

---

##  Repository Structure

```text
CodeAlpha_FullStack_Projects/
├── Task1_Ecommerce_Store/
│   ├── frontend/          # HTML, CSS, JavaScript UI templates & assets
│   ├── backend/           # Django / Express.js REST APIs & business logic
│ 
├── Task2_Social_Media_Platform/
│   ├── frontend/          # Feed, Profile, and Auth views
│   ├── backend/           # Models, controllers, and social graph APIs
│
├── Task3_Project_Management_Tool/
│   ├── frontend/          # Interactive Kanban board & task modals
│   ├── backend/           # Auth, board management & WebSocket server
│
├── Task4_RealTime_Communication_App/
│   ├── client/            # WebRTC peer logic, Canvas whiteboard & UI
│   ├── server/            # Socket.io signaling & secure auth backend
│
└── README.md
