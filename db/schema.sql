-- Ticket Desk database schema for SQL Server 2016 or newer (also works on Azure SQL).
-- Safe to run more than once. "npm run db:setup" runs this file for you.
-- Create an empty database first (for example: CREATE DATABASE TicketDesk;), then run the setup.

SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- ---------------------------------------------------------------- Users
IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Users (
    Id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
    Name         NVARCHAR(100)  NOT NULL,
    Email        NVARCHAR(200)  NOT NULL,
    PasswordHash NVARCHAR(100)  NOT NULL,
    Role         NVARCHAR(20)   NOT NULL,
    IsActive     BIT            NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT 1,
    CreatedAt    DATETIME2(0)   NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Users_Email UNIQUE (Email),
    CONSTRAINT CK_Users_Role CHECK (Role IN (N'admin', N'agent', N'requester'))
  );
END
GO

-- ----------------------------------------------------------- Categories
-- DefaultAssigneeId feeds the "assign by category" automation.
IF OBJECT_ID(N'dbo.Categories', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Categories (
    Id                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Categories PRIMARY KEY,
    Name              NVARCHAR(80) NOT NULL,
    DefaultAssigneeId INT NULL CONSTRAINT FK_Categories_Assignee REFERENCES dbo.Users (Id),
    CONSTRAINT UQ_Categories_Name UNIQUE (Name)
  );
END
GO

-- -------------------------------------------------------------- Tickets
-- A subtask is a ticket with ParentId set (one level only, enforced by the app).
IF OBJECT_ID(N'dbo.Tickets', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Tickets (
    Id             INT IDENTITY(1001,1) NOT NULL CONSTRAINT PK_Tickets PRIMARY KEY,
    ParentId       INT NULL CONSTRAINT FK_Tickets_Parent REFERENCES dbo.Tickets (Id),
    Title          NVARCHAR(250) NOT NULL,
    Description    NVARCHAR(MAX) NULL,
    Status         NVARCHAR(20)  NOT NULL CONSTRAINT DF_Tickets_Status DEFAULT N'Open',
    Priority       NVARCHAR(10)  NOT NULL CONSTRAINT DF_Tickets_Priority DEFAULT N'Medium',
    CategoryId     INT NULL CONSTRAINT FK_Tickets_Category REFERENCES dbo.Categories (Id),
    RequesterId    INT NOT NULL CONSTRAINT FK_Tickets_Requester REFERENCES dbo.Users (Id),
    AssigneeId     INT NULL CONSTRAINT FK_Tickets_Assignee REFERENCES dbo.Users (Id),
    DueDate        DATE NULL,
    DueAlertSentAt DATETIME2(0) NULL,
    CreatedAt      DATETIME2(0) NOT NULL CONSTRAINT DF_Tickets_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt      DATETIME2(0) NOT NULL CONSTRAINT DF_Tickets_UpdatedAt DEFAULT SYSUTCDATETIME(),
    ClosedAt       DATETIME2(0) NULL,
    CONSTRAINT CK_Tickets_Status   CHECK (Status IN (N'Open', N'In progress', N'Waiting', N'Done')),
    CONSTRAINT CK_Tickets_Priority CHECK (Priority IN (N'Low', N'Medium', N'High'))
  );
  CREATE INDEX IX_Tickets_Parent    ON dbo.Tickets (ParentId);
  CREATE INDEX IX_Tickets_Status    ON dbo.Tickets (Status);
  CREATE INDEX IX_Tickets_Assignee  ON dbo.Tickets (AssigneeId);
  CREATE INDEX IX_Tickets_Requester ON dbo.Tickets (RequesterId);
END
GO

-- -------------------------------------------------------- StatusHistory
-- One row per status change. It is the source for "time in each status".
IF OBJECT_ID(N'dbo.StatusHistory', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.StatusHistory (
    Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_StatusHistory PRIMARY KEY,
    TicketId   INT NOT NULL CONSTRAINT FK_StatusHistory_Ticket REFERENCES dbo.Tickets (Id) ON DELETE CASCADE,
    FromStatus NVARCHAR(20) NULL,
    ToStatus   NVARCHAR(20) NOT NULL,
    ChangedBy  INT NULL CONSTRAINT FK_StatusHistory_User REFERENCES dbo.Users (Id),
    ChangedAt  DATETIME2(0) NOT NULL CONSTRAINT DF_StatusHistory_ChangedAt DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_StatusHistory_Ticket ON dbo.StatusHistory (TicketId, ChangedAt);
END
GO

-- ------------------------------------------------------------- Comments
IF OBJECT_ID(N'dbo.Comments', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Comments (
    Id        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Comments PRIMARY KEY,
    TicketId  INT NOT NULL CONSTRAINT FK_Comments_Ticket REFERENCES dbo.Tickets (Id) ON DELETE CASCADE,
    UserId    INT NOT NULL CONSTRAINT FK_Comments_User REFERENCES dbo.Users (Id),
    Body      NVARCHAR(MAX) NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_Comments_CreatedAt DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_Comments_Ticket ON dbo.Comments (TicketId, CreatedAt);
END
GO

-- --------------------------------------------------------- Attachments
-- The file itself lives in UPLOAD_DIR under StoredName.
IF OBJECT_ID(N'dbo.Attachments', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Attachments (
    Id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Attachments PRIMARY KEY,
    TicketId    INT NOT NULL CONSTRAINT FK_Attachments_Ticket REFERENCES dbo.Tickets (Id) ON DELETE CASCADE,
    UserId      INT NOT NULL CONSTRAINT FK_Attachments_User REFERENCES dbo.Users (Id),
    FileName    NVARCHAR(260) NOT NULL,
    StoredName  NVARCHAR(100) NOT NULL,
    ContentType NVARCHAR(150) NOT NULL,
    SizeBytes   BIGINT NOT NULL,
    CreatedAt   DATETIME2(0) NOT NULL CONSTRAINT DF_Attachments_CreatedAt DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_Attachments_Ticket ON dbo.Attachments (TicketId);
END
GO

-- ---------------------------------------------------------- TimeEntries
-- Source 'timer': StartedAt is set, EndedAt stays NULL while the timer runs.
-- Source 'manual': hours typed in by the user (StartedAt = EndedAt = when it was added).
IF OBJECT_ID(N'dbo.TimeEntries', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.TimeEntries (
    Id        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TimeEntries PRIMARY KEY,
    TicketId  INT NOT NULL CONSTRAINT FK_TimeEntries_Ticket REFERENCES dbo.Tickets (Id) ON DELETE CASCADE,
    UserId    INT NOT NULL CONSTRAINT FK_TimeEntries_User REFERENCES dbo.Users (Id),
    StartedAt DATETIME2(0) NOT NULL,
    EndedAt   DATETIME2(0) NULL,
    Seconds   INT NOT NULL CONSTRAINT DF_TimeEntries_Seconds DEFAULT 0,
    Note      NVARCHAR(250) NULL,
    Source    NVARCHAR(10) NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_TimeEntries_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_TimeEntries_Source CHECK (Source IN (N'timer', N'manual')),
    CONSTRAINT CK_TimeEntries_Seconds CHECK (Seconds >= 0)
  );
  CREATE INDEX IX_TimeEntries_Ticket ON dbo.TimeEntries (TicketId);
  CREATE INDEX IX_TimeEntries_User   ON dbo.TimeEntries (UserId, StartedAt);
END
GO

-- A user can only have one running timer at a time.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_TimeEntries_OneRunning' AND object_id = OBJECT_ID(N'dbo.TimeEntries'))
BEGIN
  CREATE UNIQUE INDEX UX_TimeEntries_OneRunning ON dbo.TimeEntries (UserId)
    WHERE EndedAt IS NULL AND Source = N'timer';
END
GO

-- ---------------------------------------------------------- EmailOutbox
-- Every email is written here first, then sent. Failed sends are retried by the scheduled job.
IF OBJECT_ID(N'dbo.EmailOutbox', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.EmailOutbox (
    Id        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EmailOutbox PRIMARY KEY,
    ToEmail   NVARCHAR(200) NOT NULL,
    Subject   NVARCHAR(250) NOT NULL,
    Body      NVARCHAR(MAX) NOT NULL,
    Status    NVARCHAR(10)  NOT NULL CONSTRAINT DF_EmailOutbox_Status DEFAULT N'pending',
    Attempts  INT NOT NULL CONSTRAINT DF_EmailOutbox_Attempts DEFAULT 0,
    LastError NVARCHAR(500) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_EmailOutbox_CreatedAt DEFAULT SYSUTCDATETIME(),
    ClaimedAt DATETIME2(0) NULL,
    SentAt    DATETIME2(0) NULL,
    CONSTRAINT CK_EmailOutbox_Status CHECK (Status IN (N'pending', N'sending', N'sent', N'failed'))
  );
  CREATE INDEX IX_EmailOutbox_Status ON dbo.EmailOutbox (Status, Id);
END
GO

-- ----------------------------------------------------- AutomationRules
-- The three phase 1 rules are fixed in code. This table only holds the on/off switch.
IF OBJECT_ID(N'dbo.AutomationRules', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.AutomationRules (
    Id        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AutomationRules PRIMARY KEY,
    Code      NVARCHAR(60)  NOT NULL,
    Name      NVARCHAR(200) NOT NULL,
    IsEnabled BIT NOT NULL CONSTRAINT DF_AutomationRules_IsEnabled DEFAULT 1,
    CONSTRAINT UQ_AutomationRules_Code UNIQUE (Code)
  );
END
GO

-- ------------------------------------------------------------ Seed data
IF NOT EXISTS (SELECT 1 FROM dbo.AutomationRules WHERE Code = N'status_done_notify_requester')
  INSERT INTO dbo.AutomationRules (Code, Name) VALUES (N'status_done_notify_requester', N'Status becomes Done, then email the requester');
IF NOT EXISTS (SELECT 1 FROM dbo.AutomationRules WHERE Code = N'assign_by_category')
  INSERT INTO dbo.AutomationRules (Code, Name) VALUES (N'assign_by_category', N'New ticket by category, then assign to the team owner');
IF NOT EXISTS (SELECT 1 FROM dbo.AutomationRules WHERE Code = N'due_passed_notify_assignee')
  INSERT INTO dbo.AutomationRules (Code, Name) VALUES (N'due_passed_notify_assignee', N'Due date passed, then email the assignee');
GO

IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE Name = N'Procurement') INSERT INTO dbo.Categories (Name) VALUES (N'Procurement');
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE Name = N'IT support')  INSERT INTO dbo.Categories (Name) VALUES (N'IT support');
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE Name = N'Inventory')   INSERT INTO dbo.Categories (Name) VALUES (N'Inventory');
IF NOT EXISTS (SELECT 1 FROM dbo.Categories WHERE Name = N'General')     INSERT INTO dbo.Categories (Name) VALUES (N'General');
GO
