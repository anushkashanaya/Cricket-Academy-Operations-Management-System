-- AlterTable
ALTER TABLE `coach` ADD COLUMN `bio` VARCHAR(1000) NULL,
    ADD COLUMN `experience` VARCHAR(150) NULL,
    ADD COLUMN `specialization` VARCHAR(150) NULL;

-- AlterTable
ALTER TABLE `leaverequest` ADD COLUMN `type` ENUM('WORK', 'PERSONAL', 'SICK') NOT NULL DEFAULT 'PERSONAL';
