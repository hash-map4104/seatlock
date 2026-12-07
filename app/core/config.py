from pydantic_settings import BaseSettings, SettingsConfigDict


#this config file is used to load environment variables from the .env file and make them available to the application

class Settings(BaseSettings):
    APP_NAME: str = "SeatLock API"
    DATABASE_URL: str
    REDIS_URL: str
    SECRET_KEY: str

    model_config = SettingsConfigDict(env_file=".env")


settings = Settings()