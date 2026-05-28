from setuptools import setup, find_packages

setup(
    name="community-pilot-ai",
    version="0.1.0",
    package_dir={"": "src"},
    packages=find_packages(where="src"),
    install_requires=[
        "langchain>=0.1.0",
        "langchain-openai>=0.0.8",
        "langchain-text-splitters>=0.0.1",
        "langgraph>=0.0.26",
        "qdrant-client>=1.8.0",
        "pydantic>=2.0.0",
        "pymupdf>=1.23.0",
        "beautifulsoup4>=4.12.0",
        "requests>=2.31.0",
    ],
)
