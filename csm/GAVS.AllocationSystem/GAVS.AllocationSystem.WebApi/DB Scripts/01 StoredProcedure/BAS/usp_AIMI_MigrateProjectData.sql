-- MOVES all AIMI data of an old project into a new project (the AIMI equivalent of the CSM
-- "Project Data Migration" page): activities (with their AI tool / accelerator / qualitative
-- benefit rows), the project's AI Adoption Metrics (AIMI_PROJECT_INFO) and the practice
-- current-phase rows (AIMI_PRACTICE_INFO).
--
--   * Everything is MOVED: once copied, the old project's activities, AI Adoption Metrics and practice rows are
--     removed from it (soft delete, ISACTIVE = 0 - the same convention as usp_AIMI_DeleteActivity), so reports
--     never count the same data under both projects.
--   * An activity is matched to the new project's own activity by PRACTICE + SDLC_PHASE + ACTIVITY.
--     A match is OVERWRITTEN with the old project's data; no match creates a new activity.
--   * The project context (PROJECT / ACCOUNT / BUSINESS_UNIT) of every migrated row is the NEW
--     project's, passed in by the caller exactly as the activity save does.
--   * @PREVIEW = 1 changes nothing and only returns what a real run would do.
--
-- Returns one row per SDLC phase of the old project:
--   IN_OLD        activities in the old project
--   TO_CREATE     activities that do not exist in the new project (created when @PREVIEW = 0)
--   TO_OVERWRITE  activities that already exist in the new project (overwritten when @PREVIEW = 0)
--   SCORED        activities that carry an AI adoption score
IF EXISTS(SELECT 1 FROM sys.procedures WHERE name ='usp_AIMI_MigrateProjectData' AND TYPE='P')
BEGIN
       DROP PROCEDURE [dbo].[usp_AIMI_MigrateProjectData]
END
GO

CREATE PROCEDURE [dbo].[usp_AIMI_MigrateProjectData]
    @OLD_PROJECT_ID VARCHAR(20),
    @NEW_PROJECT_ID VARCHAR(20),
    @NEW_PROJECT NVARCHAR(200) = NULL,
    @NEW_ACCOUNT NVARCHAR(200) = NULL,
    @NEW_BUSINESS_UNIT VARCHAR(100) = NULL,
    @PREVIEW BIT = 0,
    @EMP_ID VARCHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @OLD_PROJECT_ID IS NULL OR @NEW_PROJECT_ID IS NULL OR LTRIM(RTRIM(@OLD_PROJECT_ID)) = '' OR LTRIM(RTRIM(@NEW_PROJECT_ID)) = ''
        THROW 50010, 'Old project and new project are both required.', 1;
    IF @OLD_PROJECT_ID = @NEW_PROJECT_ID
        THROW 50011, 'Old project and new project must be different.', 1;

    -- One row per active old activity, with the new project's matching activity (if any).
    SELECT o.ID AS OLD_ID,
           o.SDLC_PHASE,
           o.AI_ADOPTION_SCORE,
           (SELECT TOP 1 n.ID
              FROM AIMI_ACTIVITY n
             WHERE n.PROJECT_ID = @NEW_PROJECT_ID AND n.ISACTIVE = 1
               AND n.PRACTICE = o.PRACTICE AND n.SDLC_PHASE = o.SDLC_PHASE AND n.ACTIVITY = o.ACTIVITY
             ORDER BY n.ID) AS NEW_ID
      INTO #MAP
      FROM AIMI_ACTIVITY o
     WHERE o.PROJECT_ID = @OLD_PROJECT_ID AND o.ISACTIVE = 1;

    -- If the old project holds duplicates of one activity, only the latest overwrites the match.
    SELECT OLD_ID, NEW_ID
      INTO #UPD
      FROM (SELECT OLD_ID, NEW_ID, ROW_NUMBER() OVER (PARTITION BY NEW_ID ORDER BY OLD_ID DESC) AS RN
              FROM #MAP WHERE NEW_ID IS NOT NULL) w
     WHERE w.RN = 1;

    IF @PREVIEW = 0
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;

            -- 1. Overwrite the activities that already exist in the new project
            UPDATE n
               SET n.PROJECT = @NEW_PROJECT, n.ACCOUNT = @NEW_ACCOUNT, n.BUSINESS_UNIT = @NEW_BUSINESS_UNIT,
                   n.APPLICABILITY = o.APPLICABILITY, n.AI_ADOPTION_SCORE = o.AI_ADOPTION_SCORE,
                   n.WORK_DONE_BY_AI = o.WORK_DONE_BY_AI, n.HOURS_SAVED = o.HOURS_SAVED,
                   n.REVENUE_GENERATED = o.REVENUE_GENERATED, n.BENEFIT_TO = o.BENEFIT_TO,
                   n.COMMENTS = o.COMMENTS, n.STATUS = o.STATUS,
                   n.ACCEPTED_SCORE = o.ACCEPTED_SCORE, n.SCORE_REVIEWED = o.SCORE_REVIEWED,
                   n.ACCEPTED_SCORE_COMMENT = o.ACCEPTED_SCORE_COMMENT,
                   n.UPDATED_BY = @EMP_ID, n.UPDATED_DATE = GETDATE()
              FROM AIMI_ACTIVITY n
              JOIN #UPD u ON u.NEW_ID = n.ID
              JOIN AIMI_ACTIVITY o ON o.ID = u.OLD_ID;

            -- 2. Create the activities that do not exist yet (MERGE ... ON 1 = 0 is the standard way
            --    to capture old-id -> new-id for a set-based insert).
            --    AIMI_ACTIVITY may also carry PRACTICE_ID (NOT NULL) and CUST_ID (Release 2.6.6 on other
            --    branches), so the insert is built to include them only where the columns exist: PRACTICE_ID is
            --    the same practice as the old row, CUST_ID is the new project's customer.
            CREATE TABLE #CREATED (OLD_ID INT NOT NULL, NEW_ID INT NOT NULL);

            DECLARE @NEW_CUST_ID VARCHAR(50) = NULL;
            IF COL_LENGTH('AIMI_ACTIVITY', 'CUST_ID') IS NOT NULL
                SELECT @NEW_CUST_ID = CUST_ID FROM PROJECT WHERE PROJ_ID = @NEW_PROJECT_ID;

            DECLARE @INS_COLS NVARCHAR(MAX) = N'', @INS_VALS NVARCHAR(MAX) = N'';
            IF COL_LENGTH('AIMI_ACTIVITY', 'PRACTICE_ID') IS NOT NULL
                SELECT @INS_COLS = @INS_COLS + N', PRACTICE_ID', @INS_VALS = @INS_VALS + N', s.PRACTICE_ID';
            IF COL_LENGTH('AIMI_ACTIVITY', 'CUST_ID') IS NOT NULL
                SELECT @INS_COLS = @INS_COLS + N', CUST_ID', @INS_VALS = @INS_VALS + N', @NEW_CUST_ID';

            DECLARE @SQL NVARCHAR(MAX) = N'
            MERGE AIMI_ACTIVITY AS t
            USING (SELECT o.*
                     FROM AIMI_ACTIVITY o
                     JOIN #MAP m ON m.OLD_ID = o.ID
                    WHERE m.NEW_ID IS NULL) AS s
               ON 1 = 0
            WHEN NOT MATCHED THEN
                INSERT (PROJECT_ID, PROJECT, ACCOUNT, BUSINESS_UNIT, PRACTICE, SDLC_PHASE, ACTIVITY,
                        APPLICABILITY, AI_ADOPTION_SCORE, WORK_DONE_BY_AI, HOURS_SAVED, REVENUE_GENERATED,
                        BENEFIT_TO, COMMENTS, STATUS, ACCEPTED_SCORE, SCORE_REVIEWED, ACCEPTED_SCORE_COMMENT,
                        CREATED_BY, CREATED_DATE, UPDATED_BY, UPDATED_DATE, ISACTIVE' + @INS_COLS + N')
                VALUES (@NEW_PROJECT_ID, @NEW_PROJECT, @NEW_ACCOUNT, @NEW_BUSINESS_UNIT, s.PRACTICE, s.SDLC_PHASE, s.ACTIVITY,
                        s.APPLICABILITY, s.AI_ADOPTION_SCORE, s.WORK_DONE_BY_AI, s.HOURS_SAVED, s.REVENUE_GENERATED,
                        s.BENEFIT_TO, s.COMMENTS, s.STATUS, s.ACCEPTED_SCORE, s.SCORE_REVIEWED, s.ACCEPTED_SCORE_COMMENT,
                        @EMP_ID, GETDATE(), @EMP_ID, GETDATE(), 1' + @INS_VALS + N')
            OUTPUT s.ID, inserted.ID INTO #CREATED (OLD_ID, NEW_ID);';

            EXEC sp_executesql @SQL,
                 N'@NEW_PROJECT_ID VARCHAR(20), @NEW_PROJECT NVARCHAR(200), @NEW_ACCOUNT NVARCHAR(200), @NEW_BUSINESS_UNIT VARCHAR(100), @EMP_ID VARCHAR(10), @NEW_CUST_ID VARCHAR(50)',
                 @NEW_PROJECT_ID, @NEW_PROJECT, @NEW_ACCOUNT, @NEW_BUSINESS_UNIT, @EMP_ID, @NEW_CUST_ID;
            -- 3. AI tool / accelerator / qualitative benefit rows of every written activity
            SELECT OLD_ID, NEW_ID INTO #COPY FROM #UPD
            UNION ALL
            SELECT OLD_ID, NEW_ID FROM #CREATED;

            DELETE t FROM AIMI_ACTIVITY_AI_TOOL t JOIN #COPY c ON c.NEW_ID = t.ACTIVITY_ID;
            INSERT INTO AIMI_ACTIVITY_AI_TOOL (ACTIVITY_ID, TOOL_NAME, ACCESS_TYPE, LICENSE_COUNT, NETWORK_TYPE)
            SELECT c.NEW_ID, t.TOOL_NAME, t.ACCESS_TYPE, t.LICENSE_COUNT, t.NETWORK_TYPE
              FROM AIMI_ACTIVITY_AI_TOOL t JOIN #COPY c ON c.OLD_ID = t.ACTIVITY_ID;

            DELETE t FROM AIMI_ACTIVITY_ACCELERATOR t JOIN #COPY c ON c.NEW_ID = t.ACTIVITY_ID;
            INSERT INTO AIMI_ACTIVITY_ACCELERATOR (ACTIVITY_ID, ACCELERATOR_NAME)
            SELECT c.NEW_ID, t.ACCELERATOR_NAME
              FROM AIMI_ACTIVITY_ACCELERATOR t JOIN #COPY c ON c.OLD_ID = t.ACTIVITY_ID;

            DELETE t FROM AIMI_ACTIVITY_QUALITATIVE_BENEFIT t JOIN #COPY c ON c.NEW_ID = t.ACTIVITY_ID;
            INSERT INTO AIMI_ACTIVITY_QUALITATIVE_BENEFIT (ACTIVITY_ID, BENEFIT_NAME)
            SELECT c.NEW_ID, t.BENEFIT_NAME
              FROM AIMI_ACTIVITY_QUALITATIVE_BENEFIT t JOIN #COPY c ON c.OLD_ID = t.ACTIVITY_ID;

            -- 4. Project-level AI Adoption Metrics (one active row per project). The new project's
            --    own FY is kept when it already has one - the old project's FY is not its FY.
            IF EXISTS (SELECT 1 FROM AIMI_PROJECT_INFO WHERE PROJECT_ID = @OLD_PROJECT_ID AND ISACTIVE = 1)
            BEGIN
                IF EXISTS (SELECT 1 FROM AIMI_PROJECT_INFO WHERE PROJECT_ID = @NEW_PROJECT_ID AND ISACTIVE = 1)
                BEGIN
                    UPDATE n
                       SET n.PEOPLE_USING_AI = o.PEOPLE_USING_AI, n.IS_PROJECT_NA = o.IS_PROJECT_NA, n.NA_COMMENTS = o.NA_COMMENTS,
                           n.LICENSE_COUNT = o.LICENSE_COUNT, n.LICENSE_PROVIDER = o.LICENSE_PROVIDER,
                           n.RUNOPS_AUTO_RESOLVED = o.RUNOPS_AUTO_RESOLVED, n.RUNOPS_MTTR_REDUCTION = o.RUNOPS_MTTR_REDUCTION,
                           n.RUNOPS_AI_AGENTS = o.RUNOPS_AI_AGENTS, n.RUNOPS_AUTOMATED_WORKFLOWS = o.RUNOPS_AUTOMATED_WORKFLOWS,
                           n.RUNOPS_MTTD = o.RUNOPS_MTTD, n.RUNOPS_MTTR = o.RUNOPS_MTTR,
                           n.ENGINEER_AI_AGENTS = o.ENGINEER_AI_AGENTS, n.ENGINEER_DELIVERY_CYCLE_TIME = o.ENGINEER_DELIVERY_CYCLE_TIME,
                           n.ENGINEER_CONTRACT_TEST_CASE_PASS_RATE = o.ENGINEER_CONTRACT_TEST_CASE_PASS_RATE,
                           n.ENGINEER_PERFORMANCE_DEFECTS_PRE_RELEASE = o.ENGINEER_PERFORMANCE_DEFECTS_PRE_RELEASE,
                           n.COMMON_ADOPTION_WORKFORCE_CERTIFICATION = o.COMMON_ADOPTION_WORKFORCE_CERTIFICATION,
                           n.COMMON_ADOPTION_EFFORTS_SAVED = o.COMMON_ADOPTION_EFFORTS_SAVED,
                           n.COMMON_DEPLOYMENT_ENGINEER = o.COMMON_DEPLOYMENT_ENGINEER,
                           n.PRESENTATION_DONE = o.PRESENTATION_DONE,
                           n.PROJECT_FY = COALESCE(n.PROJECT_FY, o.PROJECT_FY),
                           n.UPDATED_BY = @EMP_ID, n.UPDATED_DATE = GETDATE()
                      FROM AIMI_PROJECT_INFO n
                      CROSS JOIN AIMI_PROJECT_INFO o
                     WHERE n.PROJECT_ID = @NEW_PROJECT_ID AND n.ISACTIVE = 1
                       AND o.PROJECT_ID = @OLD_PROJECT_ID AND o.ISACTIVE = 1;
                END
                ELSE
                BEGIN
                    INSERT INTO AIMI_PROJECT_INFO
                        (PROJECT_ID, PEOPLE_USING_AI, IS_PROJECT_NA, NA_COMMENTS, LICENSE_COUNT, LICENSE_PROVIDER,
                         RUNOPS_AUTO_RESOLVED, RUNOPS_MTTR_REDUCTION, RUNOPS_AI_AGENTS, RUNOPS_AUTOMATED_WORKFLOWS, RUNOPS_MTTD, RUNOPS_MTTR,
                         ENGINEER_AI_AGENTS, ENGINEER_DELIVERY_CYCLE_TIME, ENGINEER_CONTRACT_TEST_CASE_PASS_RATE, ENGINEER_PERFORMANCE_DEFECTS_PRE_RELEASE,
                         COMMON_ADOPTION_WORKFORCE_CERTIFICATION, COMMON_ADOPTION_EFFORTS_SAVED, COMMON_DEPLOYMENT_ENGINEER,
                         PRESENTATION_DONE, PROJECT_FY, CREATED_BY, CREATED_DATE, UPDATED_BY, UPDATED_DATE, ISACTIVE)
                    SELECT TOP 1
                         @NEW_PROJECT_ID, PEOPLE_USING_AI, IS_PROJECT_NA, NA_COMMENTS, LICENSE_COUNT, LICENSE_PROVIDER,
                         RUNOPS_AUTO_RESOLVED, RUNOPS_MTTR_REDUCTION, RUNOPS_AI_AGENTS, RUNOPS_AUTOMATED_WORKFLOWS, RUNOPS_MTTD, RUNOPS_MTTR,
                         ENGINEER_AI_AGENTS, ENGINEER_DELIVERY_CYCLE_TIME, ENGINEER_CONTRACT_TEST_CASE_PASS_RATE, ENGINEER_PERFORMANCE_DEFECTS_PRE_RELEASE,
                         COMMON_ADOPTION_WORKFORCE_CERTIFICATION, COMMON_ADOPTION_EFFORTS_SAVED, COMMON_DEPLOYMENT_ENGINEER,
                         PRESENTATION_DONE, PROJECT_FY, @EMP_ID, GETDATE(), @EMP_ID, GETDATE(), 1
                      FROM AIMI_PROJECT_INFO
                     WHERE PROJECT_ID = @OLD_PROJECT_ID AND ISACTIVE = 1;
                END
            END

            -- 5. Practice current-phase rows (one active row per project + practice)
            UPDATE n
               SET n.CURRENT_PHASE = o.CURRENT_PHASE, n.UPDATED_BY = @EMP_ID, n.UPDATED_DATE = GETDATE()
              FROM AIMI_PRACTICE_INFO n
              JOIN AIMI_PRACTICE_INFO o ON o.PRACTICE = n.PRACTICE AND o.PROJECT_ID = @OLD_PROJECT_ID AND o.ISACTIVE = 1
             WHERE n.PROJECT_ID = @NEW_PROJECT_ID AND n.ISACTIVE = 1;

            INSERT INTO AIMI_PRACTICE_INFO (PROJECT_ID, PRACTICE, CURRENT_PHASE, CREATED_BY, CREATED_DATE, UPDATED_BY, UPDATED_DATE, ISACTIVE)
            SELECT @NEW_PROJECT_ID, o.PRACTICE, o.CURRENT_PHASE, @EMP_ID, GETDATE(), @EMP_ID, GETDATE(), 1
              FROM AIMI_PRACTICE_INFO o
             WHERE o.PROJECT_ID = @OLD_PROJECT_ID AND o.ISACTIVE = 1
               AND NOT EXISTS (SELECT 1 FROM AIMI_PRACTICE_INFO n
                                WHERE n.PROJECT_ID = @NEW_PROJECT_ID AND n.PRACTICE = o.PRACTICE AND n.ISACTIVE = 1);

            -- 6. Everything now lives in the new project: remove it from the old one
            UPDATE a
               SET a.ISACTIVE = 0, a.UPDATED_BY = @EMP_ID, a.UPDATED_DATE = GETDATE()
              FROM AIMI_ACTIVITY a
              JOIN #MAP m ON m.OLD_ID = a.ID;

            UPDATE AIMI_PROJECT_INFO
               SET ISACTIVE = 0, UPDATED_BY = @EMP_ID, UPDATED_DATE = GETDATE()
             WHERE PROJECT_ID = @OLD_PROJECT_ID AND ISACTIVE = 1;

            UPDATE AIMI_PRACTICE_INFO
               SET ISACTIVE = 0, UPDATED_BY = @EMP_ID, UPDATED_DATE = GETDATE()
             WHERE PROJECT_ID = @OLD_PROJECT_ID AND ISACTIVE = 1;

            COMMIT TRANSACTION;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            THROW;
        END CATCH
    END

    -- Same shape for a preview and a real run (counts are taken before any change above).
    SELECT m.SDLC_PHASE AS SDLC_PHASE,
           COUNT(*) AS IN_OLD,
           SUM(CASE WHEN m.NEW_ID IS NULL THEN 1 ELSE 0 END) AS TO_CREATE,
           SUM(CASE WHEN u.OLD_ID IS NOT NULL THEN 1 ELSE 0 END) AS TO_OVERWRITE,
           SUM(CASE WHEN m.AI_ADOPTION_SCORE IS NOT NULL THEN 1 ELSE 0 END) AS SCORED
      FROM #MAP m
      LEFT JOIN #UPD u ON u.OLD_ID = m.OLD_ID
     GROUP BY m.SDLC_PHASE
     ORDER BY MIN(m.OLD_ID);
END
GO
