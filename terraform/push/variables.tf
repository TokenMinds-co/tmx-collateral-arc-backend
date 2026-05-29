variable "db_name" {
  description = "The name of the database"
  type        = string
}

variable "db_username" {
  description = "The username for the RDS instance"
  type        = string
}

variable "db_password" {
  description = "The password for the RDS instance"
  type        = string
}

variable "fingerprint" {
  description = "The fingerprint value for the backend application"
  type        = string
}

variable "project_name" {
  description = "The name of the project"
  type        = string
}